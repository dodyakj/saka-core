using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Saka.SharedKernel.Licensing;

namespace Saka.Core.Infrastructure.Security;

public sealed record SignedLicenseEnvelope(
    string PayloadBase64,
    string SignatureBase64
);

public sealed class RsaLicenseService : ILicenseService
{
    private readonly string _publicKeyPem;
    private readonly string? _licenseFilePath;
    private readonly object _lock = new();
    private LicensePayload? _activeLicense;

    public RsaLicenseService(string publicKeyPem, string? licenseFilePath = null)
    {
        _publicKeyPem = publicKeyPem;
        _licenseFilePath = licenseFilePath;

        if (!string.IsNullOrWhiteSpace(licenseFilePath) && File.Exists(licenseFilePath))
        {
            var raw = File.ReadAllText(licenseFilePath);
            ActivateLicense(raw);
        }
    }

    public SakaEdition CurrentEdition
    {
        get
        {
            lock (_lock)
            {
                return _activeLicense is not null && _activeLicense.ExpiresAt >= DateOnly.FromDateTime(DateTime.UtcNow)
                    ? _activeLicense.Edition
                    : SakaEdition.Core;
            }
        }
    }

    public LicensePayload? ActiveLicense
    {
        get
        {
            lock (_lock)
            {
                return _activeLicense;
            }
        }
    }

    public bool IsFeatureEnabled(string featureCode)
    {
        lock (_lock)
        {
            if (_activeLicense is null || _activeLicense.Edition != SakaEdition.Prime)
                return false;

            if (_activeLicense.ExpiresAt < DateOnly.FromDateTime(DateTime.UtcNow))
                return false;

            return _activeLicense.EnabledFeatures.Contains("*")
                || _activeLicense.EnabledFeatures.Contains(featureCode, StringComparer.OrdinalIgnoreCase);
        }
    }

    public (bool Success, string Message) ActivateLicense(string signedLicenseContent)
    {
        if (string.IsNullOrWhiteSpace(signedLicenseContent))
            return (false, "Konten lisensi kosong.");

        try
        {
            var envelope = JsonSerializer.Deserialize<SignedLicenseEnvelope>(signedLicenseContent, new JsonSerializerOptions
            {
                PropertyNameCaseInsensitive = true
            });

            if (envelope is null || string.IsNullOrWhiteSpace(envelope.PayloadBase64) || string.IsNullOrWhiteSpace(envelope.SignatureBase64))
                return (false, "Format file saka-prime.lic tidak valid.");

            byte[] payloadBytes = Convert.FromBase64String(envelope.PayloadBase64);
            byte[] signatureBytes = Convert.FromBase64String(envelope.SignatureBase64);

            using var rsa = RSA.Create();
            rsa.ImportFromPem(_publicKeyPem);

            bool verified = rsa.VerifyData(payloadBytes, signatureBytes, HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1);
            if (!verified)
                return (false, "Verifikasi RSA Signature gagal: lisensi tidak sah atau telah dimodifikasi.");

            var payloadJson = Encoding.UTF8.GetString(payloadBytes);
            var payload = JsonSerializer.Deserialize<LicensePayload>(payloadJson, new JsonSerializerOptions
            {
                PropertyNameCaseInsensitive = true
            });

            if (payload is null)
                return (false, "Payload lisensi tidak dapat dibaca.");

            if (payload.ExpiresAt < DateOnly.FromDateTime(DateTime.UtcNow))
                return (false, $"Lisensi telah kedaluwarsa pada {payload.ExpiresAt:yyyy-MM-dd}.");

            lock (_lock)
            {
                _activeLicense = payload;
            }

            if (!string.IsNullOrWhiteSpace(_licenseFilePath))
            {
                var dir = Path.GetDirectoryName(_licenseFilePath);
                if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);
                File.WriteAllText(_licenseFilePath, signedLicenseContent);
            }

            return (true, $"Lisensi SAKA {payload.Edition} aktif untuk {payload.CustomerName} hingga {payload.ExpiresAt:yyyy-MM-dd}.");
        }
        catch (Exception ex)
        {
            return (false, $"Gagal memproses lisensi: {ex.Message}");
        }
    }
}
