using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Saka.Core.Infrastructure.Security;
using Saka.SharedKernel.Licensing;
using Saka.SharedKernel.Security;
using Xunit;

namespace Saka.Core.Tests;

public sealed class SecurityAndLicensingTests
{
    [Fact]
    public void PasswordHasher_HashesAndVerifiesCorrectly()
    {
        var hash = SakaPasswordHasher.HashPassword("Saka@2026!");
        Assert.StartsWith("PBKDF2-SHA512$210000$", hash);
        Assert.True(SakaPasswordHasher.VerifyPassword("Saka@2026!", hash));
        Assert.False(SakaPasswordHasher.VerifyPassword("WrongPassword", hash));
    }

    [Theory]
    [InlineData("file:///etc/passwd", false)]
    [InlineData("http://169.254.169.254/latest/meta-data/", false)]
    [InlineData("http://127.0.0.1:5080/api/health", false)]
    [InlineData("http://10.0.0.5/internal", false)]
    [InlineData("http://192.168.1.1/admin", false)]
    [InlineData("https://1.1.1.1/webhook", true)]
    public void SsrfGuard_BlocksLocalAndMetadataTargets(string url, bool expectedSafe)
    {
        var (isSafe, _) = SsrfGuard.ValidateOutboundUrl(url);
        Assert.Equal(expectedSafe, isSafe);
    }

    [Fact]
    public void SpreadsheetExportSanitizer_NeutralizesFormulaInjection()
    {
        Assert.Equal("\"'=CMD('calc')\"", SpreadsheetExportSanitizer.SanitizeCell("=CMD('calc')"));
        Assert.Equal("\"'+1+1\"", SpreadsheetExportSanitizer.SanitizeCell("+1+1"));
        Assert.Equal("\"'@SUM(A1:A2)\"", SpreadsheetExportSanitizer.SanitizeCell("@SUM(A1:A2)"));
        Assert.Equal("\"Normal Text\"", SpreadsheetExportSanitizer.SanitizeCell("Normal Text"));
    }

    [Fact]
    public void SafeFileUploadValidator_BlocksNonAdminSvgAndHtml_AllowsAdmin()
    {
        Assert.False(SafeFileUploadValidator.Validate("invoice.svg", isAdmin: false).IsAllowed);
        Assert.False(SafeFileUploadValidator.Validate("payload.html", isAdmin: false).IsAllowed);
        Assert.True(SafeFileUploadValidator.Validate("invoice.pdf", isAdmin: false).IsAllowed);
        Assert.True(SafeFileUploadValidator.Validate("template.svg", isAdmin: true).IsAllowed);
    }

    [Fact]
    public void SafeRedirectValidator_BlocksOpenRedirects()
    {
        Assert.True(SafeRedirectValidator.IsSafeLocalRedirect("/sales/orders"));
        Assert.False(SafeRedirectValidator.IsSafeLocalRedirect("https://evil.example/phish"));
        Assert.False(SafeRedirectValidator.IsSafeLocalRedirect("//evil.example"));
    }

    [Fact]
    public void RsaLicenseService_VerifiesValidSignature_AndRejectsTamperedPayload()
    {
        using var rsa = RSA.Create(2048);
        string publicPem = rsa.ExportSubjectPublicKeyInfoPem();

        var payload = new LicensePayload(
            "LIC-TEST-001",
            "PT Maju Jaya Nusantara",
            "SAKA-JKT",
            SakaEdition.Prime,
            DateOnly.FromDateTime(DateTime.UtcNow.AddDays(365)),
            ["MRP_II", "CONSOLIDATION", "SAKA_INSIGHT"]
        );
        byte[] payloadBytes = Encoding.UTF8.GetBytes(JsonSerializer.Serialize(payload));
        byte[] signature = rsa.SignData(payloadBytes, HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1);

        string validLic = JsonSerializer.Serialize(new SignedLicenseEnvelope(
            Convert.ToBase64String(payloadBytes),
            Convert.ToBase64String(signature)
        ));

        var svc = new RsaLicenseService(publicPem);
        Assert.Equal(SakaEdition.Core, svc.CurrentEdition);

        var (ok, _) = svc.ActivateLicense(validLic);
        Assert.True(ok);
        Assert.Equal(SakaEdition.Prime, svc.CurrentEdition);
        Assert.True(svc.IsFeatureEnabled("MRP_II"));
        Assert.False(svc.IsFeatureEnabled("UNKNOWN_FEATURE"));

        // Tamper payload
        payloadBytes[0] ^= 0xFF;
        string tamperedLic = JsonSerializer.Serialize(new SignedLicenseEnvelope(
            Convert.ToBase64String(payloadBytes),
            Convert.ToBase64String(signature)
        ));
        var svc2 = new RsaLicenseService(publicPem);
        Assert.False(svc2.ActivateLicense(tamperedLic).Success);
        Assert.Equal(SakaEdition.Core, svc2.CurrentEdition);
    }

    [Theory]
    [InlineData("openrouter", "SuperAdmin#2026!", false)]
    [InlineData("openrouter", "sk-or-v1-0123456789abcdef0123", true)]
    [InlineData("anthropic", "sk-or-v1-0123456789abcdef0123", false)]
    [InlineData("openai", "sk-proj-0123456789abcdef", true)]
    public void AiApiKey_RejectsValuesThatAreNotKeys(string provider, string key, bool ok) =>
        Assert.Equal(ok, Saka.Modules.AiChat.AiSettingsStore.KeyProblem(provider, key) is null);
}
