using System.Text.Json;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.Extensions.Hosting;

namespace Saka.Modules.Attachments;

public sealed record MinioSettingsInput(string? Endpoint, string? AccessKey, string? SecretKey, string? Bucket, bool? UseSsl, bool? ClearSecret = null);

public sealed record MinioSettings(string Endpoint, string AccessKey, string? SecretProtected, string? SecretHint, string Bucket, bool UseSsl, DateTime? UpdatedAt, string Source)
{
    public bool Configured => !string.IsNullOrWhiteSpace(Endpoint);
    public string Fingerprint => $"{Endpoint}|{AccessKey}|{SecretProtected}|{Bucket}|{UseSsl}";
}

/// <summary>
/// Per-company MinIO settings (App_Data/storage/{companyId}.json). Secret key encrypted with Data Protection.
/// Falls back to SAKA_MINIO_* environment variables.
/// </summary>
public sealed class StorageSettingsStore
{
    public const string AddonId = "saka.addon.storage-minio";
    private static readonly JsonSerializerOptions Json = new() { WriteIndented = true };
    private readonly string _dir;
    private readonly IDataProtector _protector;
    private readonly object _lock = new();

    public StorageSettingsStore(IHostEnvironment env, IDataProtectionProvider dp)
    {
        _dir = Path.Combine(env.ContentRootPath, "App_Data", "storage");
        _protector = dp.CreateProtector("Saka.Attachments.MinioSecret.v1");
    }

    private string PathFor(Guid companyId) => Path.Combine(_dir, $"{companyId:N}.json");

    public MinioSettings Get(Guid companyId)
    {
        var path = PathFor(companyId);
        if (File.Exists(path))
        {
            try
            {
                if (JsonSerializer.Deserialize<MinioSettings>(File.ReadAllText(path)) is { } s) return s with { Source = "settings" };
            }
            catch (JsonException) { }
        }
        var secret = Environment.GetEnvironmentVariable("SAKA_MINIO_SECRET_KEY");
        return new MinioSettings(
            Environment.GetEnvironmentVariable("SAKA_MINIO_ENDPOINT") ?? "",
            Environment.GetEnvironmentVariable("SAKA_MINIO_ACCESS_KEY") ?? "",
            null,
            string.IsNullOrEmpty(secret) ? null : "••••",
            Environment.GetEnvironmentVariable("SAKA_MINIO_BUCKET") is { Length: > 0 } b ? b : "saka-attachments",
            string.Equals(Environment.GetEnvironmentVariable("SAKA_MINIO_SSL"), "true", StringComparison.OrdinalIgnoreCase),
            null,
            string.IsNullOrEmpty(Environment.GetEnvironmentVariable("SAKA_MINIO_ENDPOINT")) ? "default" : "env");
    }

    public string? GetSecret(Guid companyId, MinioSettings s)
    {
        if (s.Source != "settings") return Environment.GetEnvironmentVariable("SAKA_MINIO_SECRET_KEY");
        if (string.IsNullOrEmpty(s.SecretProtected)) return null;
        try { return _protector.Unprotect(s.SecretProtected); }
        catch (System.Security.Cryptography.CryptographicException) { return null; }
    }

    public static string? Validate(MinioSettingsInput i)
    {
        if (string.IsNullOrWhiteSpace(i.Endpoint)) return null; // empty endpoint = use local filestore
        var host = i.Endpoint.Replace("https://", "").Replace("http://", "").TrimEnd('/');
        if (host.Contains('/') || host.Contains(' ') || host.Length > 253) return "Endpoint harus host[:port], mis. minio.local:9000.";
        if (i.Bucket is { Length: > 0 } b && !System.Text.RegularExpressions.Regex.IsMatch(b, "^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$"))
            return "Nama bucket tidak valid (huruf kecil, angka, titik, strip; 3–63 karakter).";
        if (i.AccessKey?.Length > 256 || i.SecretKey?.Length > 512) return "Kredensial terlalu panjang.";
        return null;
    }

    /// <summary>Merge input over current settings (key empty = keep stored secret).</summary>
    public (MinioSettings Settings, string? Secret) Resolve(Guid companyId, MinioSettingsInput i)
    {
        var cur = Get(companyId);
        var secret = !string.IsNullOrWhiteSpace(i.SecretKey) ? i.SecretKey.Trim() : i.ClearSecret == true ? null : GetSecret(companyId, cur);
        var s = new MinioSettings(
            (i.Endpoint ?? "").Trim().TrimEnd('/'),
            (i.AccessKey ?? "").Trim(),
            null, null,
            string.IsNullOrWhiteSpace(i.Bucket) ? "saka-attachments" : i.Bucket.Trim(),
            i.UseSsl ?? i.Endpoint?.StartsWith("https://", StringComparison.OrdinalIgnoreCase) ?? false,
            DateTime.UtcNow, "settings");
        return (s, secret);
    }

    public MinioSettings Save(Guid companyId, MinioSettingsInput input)
    {
        var (s, secret) = Resolve(companyId, input);
        var saved = s with
        {
            SecretProtected = string.IsNullOrEmpty(secret) ? null : _protector.Protect(secret),
            SecretHint = string.IsNullOrEmpty(secret) ? null : secret.Length <= 6 ? "••••" : $"••••{secret[^3..]}"
        };
        lock (_lock)
        {
            Directory.CreateDirectory(_dir);
            var path = PathFor(companyId);
            File.WriteAllText(path, JsonSerializer.Serialize(saved, Json));
            if (!OperatingSystem.IsWindows()) File.SetUnixFileMode(path, UnixFileMode.UserRead | UnixFileMode.UserWrite);
        }
        return saved;
    }

    public static object View(MinioSettings s, bool addonInstalled) => new
    {
        addonInstalled,
        endpoint = s.Endpoint,
        accessKey = s.AccessKey,
        hasSecret = s.SecretHint is not null,
        secretHint = s.SecretHint,
        bucket = s.Bucket,
        useSsl = s.UseSsl,
        updatedAt = s.UpdatedAt,
        source = s.Source
    };
}
