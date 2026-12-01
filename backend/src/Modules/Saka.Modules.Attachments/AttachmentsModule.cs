using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Saka.SharedKernel.Licensing;
using Saka.SharedKernel.Modules;
using Saka.SharedKernel.Security;

namespace Saka.Modules.Attachments;

/// <summary>
/// ir.attachment equivalent: files attached to any record (res_model + res_id),
/// stored in MinIO when configured, otherwise in a local filestore.
/// </summary>
public sealed partial class AttachmentsModule : ISakaModule
{
    public string Id => "saka.core.attachments";
    public string Name => "SAKA Attachments";
    public string Category => "Technical";
    public SakaEdition RequiredEdition => SakaEdition.Core;

    public const long MaxBytes = 25 * 1024 * 1024;

    /// <summary>res_model → (read permission, write permission).</summary>
    private static readonly Dictionary<string, (string Read, string Write)> Models = new()
    {
        ["sale.order"] = ("sales.order.read", "sales.order.write"),
        ["purchase.order"] = ("purchase.order.read", "purchase.order.write"),
        ["account.move"] = ("invoicing.invoice.read", "invoicing.invoice.write"),
        ["account.journal.entry"] = ("accounting.journal.read", "accounting.journal.write"),
        ["res.partner"] = ("partners.read", "partners.write"),
        ["product.product"] = ("inventory.stock.read", "inventory.stock.write")
    };

    [GeneratedRegex("^[A-Za-z0-9-]{1,64}$")]
    private static partial Regex ResIdRx();

    [GeneratedRegex("^[0-9a-f]{32}$")]
    private static partial Regex AttIdRx();

    public void ConfigureServices(IServiceCollection services, IConfiguration configuration)
    {
        services.AddDataProtection();
        services.AddSingleton<StorageSettingsStore>();
        services.AddSingleton<FileStoreProvider>();
    }

    private static IResult? Check(string? model, string? resId, ITenantContext tenant, bool write, out string prefix)
    {
        prefix = "";
        if (model is null || !Models.TryGetValue(model, out var perms))
            return Results.BadRequest(new { error = "Model tidak didukung untuk attachment." });
        if (resId is null || !ResIdRx().IsMatch(resId))
            return Results.BadRequest(new { error = "res_id tidak valid." });
        if (!tenant.HasPermission(write ? perms.Write : perms.Read))
            return Results.Json(new { error = $"Tidak punya izin {(write ? perms.Write : perms.Read)}." }, statusCode: 403);
        prefix = $"{tenant.CompanyId:N}/{model}/{resId}";
        return null;
    }

    private static string SafeName(string name)
    {
        var n = Path.GetFileName(name ?? "file").Trim();
        n = new string(n.Where(c => !char.IsControl(c) && c is not ('/' or '\\' or '"')).ToArray());
        if (n.Length > 180) n = n[..180];
        return string.IsNullOrWhiteSpace(n) ? "file" : n;
    }

    private static object View(AttachmentInfo a) => new
    {
        id = a.Id,
        name = a.FileName,
        size = a.Size,
        contentType = a.ContentType,
        uploadedAt = a.UploadedAt,
        uploadedBy = a.UploadedBy
    };

    public void MapEndpoints(IEndpointRouteBuilder endpoints)
    {
        var group = endpoints.MapGroup("/api/attachments").RequireAuthorization().WithTags("Attachments");

        group.MapGet("/storage", async (ITenantContext tenant, FileStoreProvider provider, IModuleStateService modules, CancellationToken ct) =>
        {
            var store = await provider.GetAsync(tenant.CompanyId, await modules.IsModuleInstalledAsync(tenant.CompanyId, StorageSettingsStore.AddonId, ct), ct);
            return Results.Ok(new { backend = store.Backend, location = store.Backend == "minio" ? store.Location : "local filestore", fallbackReason = provider.FallbackReason(tenant.CompanyId), maxBytes = MaxBytes });
        });

        // ---- Settings → Storage (add-on saka.addon.storage-minio) ----
        group.MapGet("/storage/settings", async (ITenantContext tenant, StorageSettingsStore store, IModuleStateService modules, CancellationToken ct) =>
            Results.Ok(StorageSettingsStore.View(store.Get(tenant.CompanyId), await modules.IsModuleInstalledAsync(tenant.CompanyId, StorageSettingsStore.AddonId, ct))))
            .WithMetadata(new RequiresPermissionAttribute("apps.manage"));

        group.MapPut("/storage/settings", async (MinioSettingsInput input, ITenantContext tenant, StorageSettingsStore store, FileStoreProvider provider, IModuleStateService modules, CancellationToken ct) =>
        {
            if (StorageSettingsStore.Validate(input) is { } err) return Results.BadRequest(new { error = err });
            var saved = store.Save(tenant.CompanyId, input);
            provider.Invalidate(tenant.CompanyId);
            return Results.Ok(StorageSettingsStore.View(saved, await modules.IsModuleInstalledAsync(tenant.CompanyId, StorageSettingsStore.AddonId, ct)));
        }).WithMetadata(new RequiresPermissionAttribute("apps.manage"));

        group.MapPost("/storage/test", async (MinioSettingsInput input, ITenantContext tenant, StorageSettingsStore store, CancellationToken ct) =>
        {
            if (StorageSettingsStore.Validate(input) is { } err) return Results.BadRequest(new { error = err });
            if (string.IsNullOrWhiteSpace(input.Endpoint)) return Results.Ok(new { ok = false, error = "Endpoint kosong — lampiran akan memakai filestore lokal." });
            var (s, secret) = store.Resolve(tenant.CompanyId, input);
            var sw = System.Diagnostics.Stopwatch.StartNew();
            try
            {
                var minio = await FileStoreProvider.ConnectAsync(s, secret, ct);
                return Results.Ok(new { ok = true, latencyMs = sw.ElapsedMilliseconds, location = minio.Location });
            }
            catch (Exception ex) when (ex is not OperationCanceledException || !ct.IsCancellationRequested)
            {
                return Results.Ok(new { ok = false, latencyMs = sw.ElapsedMilliseconds, error = ex.Message });
            }
        }).WithMetadata(new RequiresPermissionAttribute("apps.manage"));

        group.MapGet("/", async (string? model, string? resId, ITenantContext tenant, FileStoreProvider provider, IModuleStateService modules, CancellationToken ct) =>
        {
            if (Check(model, resId, tenant, false, out var prefix) is { } err) return err;
            var store = await provider.GetAsync(tenant.CompanyId, await modules.IsModuleInstalledAsync(tenant.CompanyId, StorageSettingsStore.AddonId, ct), ct);
            var list = await store.ListAsync(prefix, ct);
            return Results.Ok(list.Select(View));
        });

        group.MapPost("/", async (HttpRequest request, ITenantContext tenant, FileStoreProvider provider, IModuleStateService modules, CancellationToken ct) =>
        {
            if (!request.HasFormContentType) return Results.BadRequest(new { error = "Gunakan multipart/form-data." });
            var form = await request.ReadFormAsync(ct);
            if (Check(form["model"], form["resId"], tenant, true, out var prefix) is { } err) return err;
            if (form.Files.Count == 0) return Results.BadRequest(new { error = "File belum dipilih." });

            var store = await provider.GetAsync(tenant.CompanyId, await modules.IsModuleInstalledAsync(tenant.CompanyId, StorageSettingsStore.AddonId, ct), ct);
            var saved = new List<object>();
            foreach (var file in form.Files.Take(10))
            {
                if (file.Length == 0) continue;
                if (file.Length > MaxBytes) return Results.BadRequest(new { error = $"{file.FileName}: melebihi batas 25 MB." });
                var id = Guid.NewGuid().ToString("N");
                var contentType = string.IsNullOrWhiteSpace(file.ContentType) ? "application/octet-stream" : file.ContentType;
                await using var s = file.OpenReadStream();
                var info = await store.SaveAsync(prefix, id, SafeName(file.FileName), contentType, s, file.Length, tenant.UserId.ToString(), ct);
                saved.Add(View(info));
            }
            return Results.Ok(saved);
        }).DisableAntiforgery();

        group.MapGet("/{id}/download", async (string id, string? model, string? resId, ITenantContext tenant, FileStoreProvider provider, IModuleStateService modules, HttpResponse response, CancellationToken ct) =>
        {
            if (Check(model, resId, tenant, false, out var prefix) is { } err) return err;
            if (!AttIdRx().IsMatch(id)) return Results.BadRequest(new { error = "id tidak valid." });
            var store = await provider.GetAsync(tenant.CompanyId, await modules.IsModuleInstalledAsync(tenant.CompanyId, StorageSettingsStore.AddonId, ct), ct);
            var opened = await store.OpenAsync(prefix, id, ct);
            if (opened is null) return Results.NotFound();
            response.Headers["X-Content-Type-Options"] = "nosniff";
            return Results.File(opened.Value.Stream, "application/octet-stream", opened.Value.Info.FileName);
        });

        group.MapDelete("/{id}", async (string id, string? model, string? resId, ITenantContext tenant, FileStoreProvider provider, IModuleStateService modules, CancellationToken ct) =>
        {
            if (Check(model, resId, tenant, true, out var prefix) is { } err) return err;
            if (!AttIdRx().IsMatch(id)) return Results.BadRequest(new { error = "id tidak valid." });
            var store = await provider.GetAsync(tenant.CompanyId, await modules.IsModuleInstalledAsync(tenant.CompanyId, StorageSettingsStore.AddonId, ct), ct);
            return await store.DeleteAsync(prefix, id, ct) ? Results.NoContent() : Results.NotFound();
        });
    }
}
