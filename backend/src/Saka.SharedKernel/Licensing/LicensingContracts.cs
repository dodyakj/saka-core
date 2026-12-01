namespace Saka.SharedKernel.Licensing;

public enum SakaEdition
{
    Core = 1,   // Open / Community Edition
    Prime = 2   // Enterprise Edition
}

public sealed record LicensePayload(
    string LicenseId,
    string CustomerName,
    string CompanyCode,
    SakaEdition Edition,
    DateOnly ExpiresAt,
    IReadOnlyCollection<string> EnabledFeatures
);

public interface ILicenseService
{
    SakaEdition CurrentEdition { get; }
    LicensePayload? ActiveLicense { get; }
    bool IsFeatureEnabled(string featureCode);
    (bool Success, string Message) ActivateLicense(string signedLicenseContent);
}

/// <summary>
/// Attribute untuk mengunci API Endpoint khusus pengguna SAKA Prime.
/// </summary>
[AttributeUsage(AttributeTargets.Class | AttributeTargets.Method, AllowMultiple = true)]
public sealed class RequiresPrimeEditionAttribute : Attribute
{
    public string FeatureCode { get; }
    public RequiresPrimeEditionAttribute(string featureCode) => FeatureCode = featureCode;
}
