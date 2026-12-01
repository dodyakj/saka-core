using System.Net;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;

namespace Saka.SharedKernel.Security;

[AttributeUsage(AttributeTargets.Class | AttributeTargets.Method, AllowMultiple = true)]
public sealed class RequiresPermissionAttribute : Attribute
{
    public string Permission { get; }
    public RequiresPermissionAttribute(string permission) => Permission = permission;
}

public interface ITenantContext
{
    Guid CompanyId { get; }
    Guid BranchId { get; }
    Guid UserId { get; }
    string Role { get; }
    IReadOnlySet<string> Permissions { get; }
    bool IsAuthenticated { get; }
    bool HasPermission(string permission);
}

public static class SakaPasswordHasher
{
    private const int SaltSize = 16;
    private const int KeySize = 64; // 512-bit
    private const int Iterations = 210_000;

    public static string HashPassword(string password)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(password);
        byte[] salt = RandomNumberGenerator.GetBytes(SaltSize);
        byte[] hash = Rfc2898DeriveBytes.Pbkdf2(password, salt, Iterations, HashAlgorithmName.SHA512, KeySize);
        return $"PBKDF2-SHA512${Iterations}${Convert.ToBase64String(salt)}${Convert.ToBase64String(hash)}";
    }

    public static bool VerifyPassword(string password, string storedHash)
    {
        if (string.IsNullOrEmpty(password) || string.IsNullOrEmpty(storedHash))
            return false;

        var parts = storedHash.Split('$');
        if (parts.Length != 4 || parts[0] != "PBKDF2-SHA512" || !int.TryParse(parts[1], out int iterations))
            return false;

        try
        {
            byte[] salt = Convert.FromBase64String(parts[2]);
            byte[] expectedHash = Convert.FromBase64String(parts[3]);
            byte[] actualHash = Rfc2898DeriveBytes.Pbkdf2(password, salt, iterations, HashAlgorithmName.SHA512, expectedHash.Length);
            return CryptographicOperations.FixedTimeEquals(actualHash, expectedHash);
        }
        catch
        {
            return false;
        }
    }
}

/// <summary>
/// Mencegah Server-Side Request Forgery (SSRF) termasuk skema file://, localhost, dan cloud metadata.
/// </summary>
public static class SsrfGuard
{
    public static (bool IsSafe, string Reason) ValidateOutboundUrl(string rawUrl)
    {
        if (!Uri.TryCreate(rawUrl, UriKind.Absolute, out var uri))
            return (false, "URL tidak valid.");

        if (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps)
            return (false, $"Skema protokol '{uri.Scheme}' diblokir oleh SSRF Guard (hanya http/https yang diizinkan).");

        if (string.IsNullOrWhiteSpace(uri.Host))
            return (false, "Host URL kosong.");

        var host = uri.Host.Trim().ToLowerInvariant();
        if (host is "localhost" or "metadata.google.internal" or "metadata")
            return (false, $"Host internal '{host}' diblokir oleh SSRF Guard.");

        if (IPAddress.TryParse(host, out var ip))
            return IsPrivateOrReservedIp(ip)
                ? (false, $"Alamat IP privat/metadata '{ip}' diblokir oleh SSRF Guard.")
                : (true, "OK");

        try
        {
            var addresses = Dns.GetHostAddresses(host);
            if (addresses.Length == 0)
                return (false, "Host tidak dapat di-resolve.");

            foreach (var addr in addresses)
            {
                if (IsPrivateOrReservedIp(addr))
                    return (false, $"Target host me-resolve ke IP internal '{addr}' yang diblokir SSRF Guard.");
            }
        }
        catch
        {
            return (false, "DNS resolution gagal atau ditolak.");
        }

        return (true, "OK");
    }

    public static bool IsPrivateOrReservedIp(IPAddress ip)
    {
        if (IPAddress.IsLoopback(ip))
            return true;

        if (ip.IsIPv4MappedToIPv6)
            ip = ip.MapToIPv4();

        if (ip.AddressFamily == AddressFamily.InterNetwork)
        {
            byte[] b = ip.GetAddressBytes();
            return b[0] == 0
                || b[0] == 10
                || b[0] == 127
                || (b[0] == 169 && b[1] == 254)
                || (b[0] == 172 && b[1] >= 16 && b[1] <= 31)
                || (b[0] == 192 && b[1] == 168)
                || (b[0] == 100 && b[1] >= 64 && b[1] <= 127);
        }

        if (ip.AddressFamily == AddressFamily.InterNetworkV6)
        {
            if (ip.IsIPv6LinkLocal || ip.IsIPv6SiteLocal || ip.IsIPv6Multicast)
                return true;

            byte[] b = ip.GetAddressBytes();
            if ((b[0] & 0xFE) == 0xFC) // fc00::/7 ULA
                return true;
        }

        return false;
    }
}

/// <summary>
/// Memastikan redirect hanya mengarah ke path relatif internal yang aman (mencegah Open Redirect).
/// </summary>
public static class SafeRedirectValidator
{
    public static bool IsSafeLocalRedirect(string? redirectUrl)
    {
        if (string.IsNullOrWhiteSpace(redirectUrl))
            return false;

        return redirectUrl.StartsWith('/') && !redirectUrl.StartsWith("//") && !redirectUrl.StartsWith("/\\");
    }
}

/// <summary>
/// Menetralkan karakter awal rumus CSV/XLSX (=, +, -, @, tab, CR) agar mencegah formula injection.
/// </summary>
public static class SpreadsheetExportSanitizer
{
    private static readonly char[] DangerousLeadingChars = ['=', '+', '-', '@', '\t', '\r'];

    public static string SanitizeCell(string? value)
    {
        if (string.IsNullOrEmpty(value))
            return "";

        string trimmed = value.TrimStart();
        string safe = trimmed.Length > 0 && DangerousLeadingChars.Contains(trimmed[0])
            ? "'" + value
            : value;

        return "\"" + safe.Replace("\"", "\"\"") + "\"";
    }
}

/// <summary>
/// Mencegah unggahan skrip aktif (XSS lewat SVG/HTML/JS) oleh pengguna non-administrator.
/// </summary>
public static class SafeFileUploadValidator
{
    private static readonly HashSet<string> AllowedExtensions = new(StringComparer.OrdinalIgnoreCase)
    {
        ".pdf", ".png", ".jpg", ".jpeg", ".webp", ".txt", ".csv", ".xlsx", ".docx"
    };

    private static readonly HashSet<string> DangerousExtensions = new(StringComparer.OrdinalIgnoreCase)
    {
        ".svg", ".html", ".htm", ".js", ".mjs", ".exe", ".dll", ".sh", ".bat", ".ps1", ".php"
    };

    public static (bool IsAllowed, string Reason) Validate(string fileName, bool isAdmin)
    {
        var ext = Path.GetExtension(fileName);
        if (string.IsNullOrWhiteSpace(ext))
            return (false, "Berkas harus memiliki ekstensi yang jelas.");

        if (DangerousExtensions.Contains(ext) && !isAdmin)
            return (false, $"Ekstensi '{ext}' diblokir bagi pengguna non-administrator untuk mencegah Stored XSS / RCE.");

        if (!AllowedExtensions.Contains(ext) && !isAdmin)
            return (false, $"Ekstensi '{ext}' tidak termasuk daftar tipe berkas yang diizinkan.");

        return (true, "OK");
    }
}

public static class SecurityPolicyCatalog
{
    public static object GetReportPolicy() => new
    {
        policyVersion = "2026.1",
        contact = "security@saka-erp.local",
        triageSlaHours = 48,
        referenceStandard = "Odoo Security Model & Responsible Disclosure (#non-qualifying parity)",
        hardeningControls = new[]
        {
            "Multi-Tenant CompanyId Query Isolation (Anti-IDOR)",
            "Server-Side RBAC ([RequiresPermission]) & RSA License Gate ([RequiresPrimeEdition])",
            "PBKDF2-HMAC-SHA512 Password Hashing (210,000 iterations)",
            "SSRF Guard (Blocks file://, loopback, RFC1918, & 169.254.169.254 metadata)",
            "CSV/XLSX Formula Injection Sanitizer & Non-Admin File Upload Guard",
            "HTTP Security Headers (CSP, X-Frame-Options: DENY, X-Content-Type-Options: nosniff, Referrer-Policy)"
        },
        inScopeCveCategories = new[]
        {
            "Authentication or Authorization Bypass / Privilege Escalation",
            "Cross-Tenant Data Disclosure (IDOR)",
            "SQL Injection & Remote Code Execution (RCE)",
            "Stored XSS by Non-Administrator Users",
            "SSRF bypassing internal network / metadata or local file:// protocol handlers",
            "Cryptographic License Signature Bypass (saka-prime.lic)"
        },
        nonQualifyingCategories = new[]
        {
            "Unsupported Browser XSS & Self-XSS",
            "Administrator 'XSS' (by design admins have full system permissions)",
            "Rate-limiting / Brute-forcing & User Enumeration",
            "File Path Disclosure & Public Information Disclosure",
            "Clickjacking, Tabnapping, Phishing, Logout CSRF, & Open Redirectors",
            "Reflected File Downloads, CSV/XLSX Formula Injection requiring warning bypass, & Referer Leaks",
            "Physical/Social Attacks & Non-Permanent DoS/DDoS",
            "Password Policies, Email Verification Bypass, & DKIM/SPF/DMARC",
            "Missing HSTS / Optional Headers or Weak Ciphers while baseline TLS remains compliant",
            "Outdated Third-Party Library scanner alerts without working SAKA PoC",
            "Default ACL rule bugs & scenarios requiring Prior Account Takeover"
        }
    };
}
