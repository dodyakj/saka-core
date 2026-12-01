using System.Globalization;
using System.Net;
using System.Text;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Saka.Core.Infrastructure.Persistence;
using Saka.SharedKernel.Orm;

namespace Saka.Modules.Base;

/// <summary>
/// Email templates (mail.template). Placeholders are a safe, data-only language — no code runs:
///   {{ object.order_number }}            field of the record
///   {{ object.partner_id.email }}        follow many2one (max 3 hops)
///   {{ object.note || 'fallback' }}      fallback when empty
///   {{ company.name }} / {{ ctx.today }}
/// Values are HTML-escaped in the body; the body itself is sanitised (script/iframe/on* removed).
/// </summary>
public sealed partial class MailTemplateRenderer(OrmService orm, ModelRegistry registry, SakaDbContext db, Saka.SharedKernel.Security.ITenantContext tenant)
{
    public sealed record Rendered(string Subject, string? EmailFrom, string? EmailTo, string? EmailCc, string BodyHtml, string? RecordName, List<string> Warnings);

    private static readonly CultureInfo Id = CultureInfo.GetCultureInfo("id-ID");
    private const int MaxHops = 3;

    [GeneratedRegex(@"\{\{\s*([a-z_][a-z0-9_]*(?:\.[a-z_][a-z0-9_]*)*)\s*(?:\|\|\s*'([^'{}]*)')?\s*\}\}", RegexOptions.IgnoreCase)]
    private static partial Regex Placeholder();

    public async Task<Rendered> RenderAsync(MailTemplate t, Guid? resId, CancellationToken ct)
    {
        var m = orm.Model(t.Model); // enforces read permission on the document model
        var rows = resId is Guid id
            ? await orm.ByIdsAsync(m, [id], ct)
            : await orm.SearchAsync(m, null, 1, 0, null, false, ct);
        var record = rows.FirstOrDefault() ?? throw new OrmException(resId is null ? $"Belum ada data {m.Description} untuk contoh." : "Record tidak ditemukan.", 404);

        var warnings = new List<string>();
        var cache = new Dictionary<string, string?>();
        var company = await db.Companies.AsNoTracking().FirstOrDefaultAsync(c => c.Id == tenant.CompanyId, ct);

        async Task<string> Expand(string? text, bool html)
        {
            if (string.IsNullOrEmpty(text)) return text ?? "";
            var sb = new StringBuilder();
            var last = 0;
            foreach (Match mt in Placeholder().Matches(text))
            {
                sb.Append(text, last, mt.Index - last);
                var path = mt.Groups[1].Value.ToLowerInvariant();
                if (!cache.TryGetValue(path, out var value))
                    cache[path] = value = await ResolveAsync(path, m, record, company, warnings, ct);
                if (string.IsNullOrEmpty(value) && mt.Groups[2].Success) value = mt.Groups[2].Value;
                sb.Append(html ? WebUtility.HtmlEncode(value ?? "") : value ?? "");
                last = mt.Index + mt.Length;
            }
            sb.Append(text, last, text.Length - last);
            return sb.ToString();
        }

        var subject = (await Expand(t.Subject, false)).ReplaceLineEndings(" ");
        return new Rendered(
            subject,
            NullIfEmpty(await Expand(t.EmailFrom, false)),
            NullIfEmpty(await Expand(t.EmailTo, false)),
            NullIfEmpty(await Expand(t.EmailCc, false)),
            Sanitize(await Expand(t.BodyHtml, true)),
            m.DisplayName(record),
            warnings.Distinct().ToList());
    }

    private static string? NullIfEmpty(string s) => string.IsNullOrWhiteSpace(s) ? null : s.Trim();

    private async Task<string?> ResolveAsync(string path, ModelInfo model, object record, Company? company, List<string> warnings, CancellationToken ct)
    {
        var parts = path.Split('.');
        switch (parts[0])
        {
            case "company":
                if (company is null || parts.Length != 2) break;
                return parts[1] switch
                {
                    "name" => company.Name,
                    "code" => company.Code,
                    "tax_id" or "vat" => company.TaxId,
                    "currency" => company.BaseCurrency,
                    _ => Unknown()
                };
            case "ctx":
                if (parts.Length == 2 && parts[1] == "today") return DateTime.Today.ToString("d MMMM yyyy", Id);
                break;
            case "object":
                if (parts.Length < 2) break;
                return await FollowAsync(model, record, parts[1..], warnings, path, ct);
        }
        return Unknown();

        string? Unknown()
        {
            warnings.Add($"Placeholder tidak dikenal: {{{{ {path} }}}}");
            return null;
        }
    }

    private async Task<string?> FollowAsync(ModelInfo m, object rec, string[] segs, List<string> warnings, string path, CancellationToken ct)
    {
        for (var hop = 0; ; hop++)
        {
            var name = segs[0];
            if (name is "display_name" or "name" && !m.Fields.ContainsKey(name)) return segs.Length == 1 ? m.DisplayName(rec) : Bad();
            if (!m.Fields.TryGetValue(name, out var f)) return Bad();
            var raw = f.Property.GetValue(rec);
            if (segs.Length == 1) return Format(f, raw);
            if (f.Type != FieldType.Many2One || f.Relation is null || hop >= MaxHops) return Bad();
            if (raw is not Guid g || g == Guid.Empty) return null;
            var co = registry.Get(f.Relation);
            if (co is null) return Bad();
            object? next;
            if (co.ReadPermission is null)
            {
                // name-only comodel (company, branch...): only display name is exposed
                if (segs.Length != 2 || segs[1] is not ("name" or "display_name")) return Bad();
                next = (await orm.ByIdsAsync(co, [g], ct)).FirstOrDefault();
                return next is null ? null : co.DisplayName(next);
            }
            try { co = orm.Model(f.Relation); }
            catch (OrmException) { warnings.Add($"Tidak punya izin membaca {co.Description} ({path})."); return null; }
            next = (await orm.ByIdsAsync(co, [g], ct)).FirstOrDefault();
            if (next is null) return null;
            m = co; rec = next; segs = segs[1..];
        }

        string? Bad()
        {
            warnings.Add($"Field tidak ada: {{{{ {path} }}}}");
            return null;
        }
    }

    private static string? Format(FieldInfo f, object? raw) => raw switch
    {
        null => null,
        decimal d when f.Type == FieldType.Monetary => "Rp " + d.ToString("N0", Id),
        decimal d => d.ToString("#,##0.##", Id),
        double d => d.ToString("#,##0.##", Id),
        bool b => b ? "Ya" : "Tidak",
        DateOnly d => d.ToString("d MMMM yyyy", Id),
        DateTime d => d.ToString("d MMMM yyyy HH:mm", Id),
        DateTimeOffset d => d.ToLocalTime().ToString("d MMMM yyyy HH:mm", Id),
        Guid => null, // bare ids are not meaningful in an email
        string s when f.Type == FieldType.Selection => f.Selection?.FirstOrDefault(x => x.Key == s).Label ?? s,
        System.Collections.IEnumerable and not string => null,
        _ => Convert.ToString(raw, Id)
    };

    // ------------------------------------------------------------------ sanitising

    [GeneratedRegex(@"<\s*(script|iframe|object|embed|frame|frameset|meta|link|base|form)\b[\s\S]*?(<\s*/\s*\1\s*>|/?>)", RegexOptions.IgnoreCase)]
    private static partial Regex DangerousTags();

    [GeneratedRegex(@"\s+on[a-z]+\s*=\s*(""[^""]*""|'[^']*'|[^\s>]+)", RegexOptions.IgnoreCase)]
    private static partial Regex EventHandlers();

    [GeneratedRegex(@"(href|src|action|formaction|xlink:href)\s*=\s*([""']?)\s*(javascript|vbscript|data(?!:image/(png|jpe?g|gif|webp)))\s*:", RegexOptions.IgnoreCase)]
    private static partial Regex DangerousUrls();

    /// <summary>Strips active content from template HTML. Previews are additionally shown in a script-less sandboxed iframe.</summary>
    public static string Sanitize(string html)
    {
        string prev;
        do
        {
            prev = html;
            html = DangerousTags().Replace(html, "");
            html = EventHandlers().Replace(html, "");
            html = DangerousUrls().Replace(html, "$1=$2#blocked:");
        } while (html != prev);
        return html;
    }

    // ------------------------------------------------------------------ defaults

    public static async Task EnsureDefaultsAsync(SakaDbContext db, Guid companyId, CancellationToken ct = default)
    {
        var have = await db.MailTemplates.Where(t => t.CompanyId == companyId).Select(t => t.Name).ToListAsync(ct);
        const string sign = "<p>Salam,<br/>{{ company.name }}</p>";
        var defaults = new[]
        {
            new MailTemplate
            {
                CompanyId = companyId, Model = "sale.order", Name = "Sales: Kirim Penawaran",
                Description = "Mengirim quotation ke pelanggan",
                Subject = "{{ company.name }} — Penawaran {{ object.order_number }}",
                EmailTo = "{{ object.partner_id.email }}",
                BodyHtml = "<p>Yth. {{ object.partner_id.name }},</p>\n<p>Bersama ini kami kirimkan penawaran <strong>{{ object.order_number }}</strong> tertanggal {{ object.order_date }} dengan total <strong>{{ object.grand_total }}</strong>.</p>\n<p>Silakan hubungi kami jika ada pertanyaan.</p>\n" + sign
            },
            new MailTemplate
            {
                CompanyId = companyId, Model = "sale.order", Name = "Sales: Konfirmasi Pesanan",
                Description = "Konfirmasi sales order",
                Subject = "{{ company.name }} — Pesanan {{ object.order_number }} dikonfirmasi",
                EmailTo = "{{ object.partner_id.email }}",
                BodyHtml = "<p>Yth. {{ object.partner_id.name }},</p>\n<p>Pesanan <strong>{{ object.order_number }}</strong> senilai <strong>{{ object.grand_total }}</strong> telah kami konfirmasi (status: {{ object.status }}).</p>\n<p>Terima kasih atas kepercayaan Anda.</p>\n" + sign
            },
            new MailTemplate
            {
                CompanyId = companyId, Model = "purchase.order", Name = "Purchase: Request for Quotation",
                Description = "Mengirim RFQ ke vendor",
                Subject = "{{ company.name }} — Permintaan Penawaran {{ object.order_number }}",
                EmailTo = "{{ object.partner_id.email }}",
                BodyHtml = "<p>Yth. {{ object.partner_id.name }},</p>\n<p>Mohon kirimkan penawaran harga untuk permintaan <strong>{{ object.order_number }}</strong> (dikirim ke {{ object.warehouse_id.name }}).</p>\n" + sign
            },
            new MailTemplate
            {
                CompanyId = companyId, Model = "account.move", Name = "Invoicing: Kirim Faktur",
                Description = "Mengirim faktur ke pelanggan",
                Subject = "{{ company.name }} — Faktur {{ object.invoice_number }}",
                EmailTo = "{{ object.partner_id.email }}",
                BodyHtml = "<p>Yth. {{ object.partner_id.name }},</p>\n<p>Terlampir faktur <strong>{{ object.invoice_number }}</strong> sebesar <strong>{{ object.grand_total }}</strong>, jatuh tempo {{ object.due_date }}.</p>\n<p>Referensi: {{ object.source_document || '-' }}</p>\n" + sign
            }
        };
        var missing = defaults.Where(d => !have.Contains(d.Name)).ToList();
        if (missing.Count == 0) return;
        db.MailTemplates.AddRange(missing);
        await db.SaveChangesAsync(ct);
    }
}
