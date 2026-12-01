using System.Security.Claims;
using Saka.SharedKernel.Licensing;
using Saka.SharedKernel.Modules;
using Saka.SharedKernel.Security;

namespace Saka.Core.Api.Security;

public sealed class HttpTenantContext : ITenantContext
{
    private readonly IHttpContextAccessor _accessor;

    public HttpTenantContext(IHttpContextAccessor accessor) => _accessor = accessor;

    private ClaimsPrincipal? User => _accessor.HttpContext?.User;

    public bool IsAuthenticated => User?.Identity?.IsAuthenticated == true;

    public Guid CompanyId =>
        Guid.TryParse(User?.FindFirstValue("company_id"), out var id) ? id : Guid.Empty;

    public Guid BranchId =>
        Guid.TryParse(User?.FindFirstValue("branch_id"), out var id) ? id : Guid.Empty;

    public Guid UserId =>
        Guid.TryParse(User?.FindFirstValue(ClaimTypes.NameIdentifier) ?? User?.FindFirstValue("sub"), out var id)
            ? id
            : Guid.Empty;

    public string Role => User?.FindFirstValue(ClaimTypes.Role) ?? string.Empty;

    public IReadOnlySet<string> Permissions
    {
        get
        {
            var raw = User?.FindFirstValue("permissions") ?? string.Empty;
            if (string.IsNullOrWhiteSpace(raw)) return new HashSet<string>();
            return raw.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
                .ToHashSet(StringComparer.OrdinalIgnoreCase);
        }
    }

    public bool HasPermission(string permission)
    {
        if (!IsAuthenticated) return false;
        if (string.Equals(Role, "SUPERADMIN", StringComparison.OrdinalIgnoreCase) ||
            string.Equals(Role, "ADMIN", StringComparison.OrdinalIgnoreCase))
            return true;
        var perms = Permissions;
        return perms.Contains("*") || perms.Contains(permission);
    }
}

public sealed class SecurityHeadersMiddleware
{
    private readonly RequestDelegate _next;

    public SecurityHeadersMiddleware(RequestDelegate next) => _next = next;

    public async Task InvokeAsync(HttpContext context)
    {
        context.Response.Headers["X-Content-Type-Options"] = "nosniff";
        context.Response.Headers["X-Frame-Options"] = "DENY";
        context.Response.Headers["Referrer-Policy"] = "strict-origin-when-cross-origin";
        context.Response.Headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()";
        context.Response.Headers["Content-Security-Policy"] =
            "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob:; frame-src 'self' blob:; object-src 'none'; frame-ancestors 'none'; connect-src 'self' ws: wss: http://localhost:* https://localhost:*;";

        await _next(context);
    }
}

public sealed class SakaSecurityGateMiddleware
{
    private readonly RequestDelegate _next;

    public SakaSecurityGateMiddleware(RequestDelegate next) => _next = next;

    public async Task InvokeAsync(
        HttpContext context,
        ITenantContext tenant,
        ILicenseService licenseService,
        IModuleStateService moduleStateService)
    {
        var endpoint = context.GetEndpoint();
        if (endpoint is null)
        {
            await _next(context);
            return;
        }

        // 0. Server-side Installed Module Enforcement (Install/Uninstall state)
        var modAttrs = endpoint.Metadata.GetOrderedMetadata<RequiresInstalledModuleAttribute>();
        if (modAttrs.Count > 0 && tenant.IsAuthenticated && tenant.CompanyId != Guid.Empty)
        {
            foreach (var attr in modAttrs)
            {
                if (!await moduleStateService.IsModuleInstalledAsync(tenant.CompanyId, attr.ModuleId, context.RequestAborted))
                {
                    context.Response.StatusCode = StatusCodes.Status403Forbidden;
                    await context.Response.WriteAsJsonAsync(new
                    {
                        error = "MODULE_NOT_INSTALLED",
                        moduleId = attr.ModuleId,
                        message = $"Modul '{attr.ModuleId}' belum terpasang atau telah di-uninstall. Instal ulang melalui SAKA Apps Store."
                    });
                    return;
                }
            }
        }

        // 1. Server-side Edition Enforcement (SAKA Prime RSA License Gate)
        var primeAttrs = endpoint.Metadata.GetOrderedMetadata<RequiresPrimeEditionAttribute>();
        if (primeAttrs.Count > 0)
        {
            foreach (var attr in primeAttrs)
            {
                if (!licenseService.IsFeatureEnabled(attr.FeatureCode))
                {
                    context.Response.StatusCode = StatusCodes.Status403Forbidden;
                    await context.Response.WriteAsJsonAsync(new
                    {
                        error = "PRIME_LICENSE_REQUIRED",
                        featureCode = attr.FeatureCode,
                        currentEdition = licenseService.CurrentEdition.ToString().ToUpperInvariant(),
                        message = $"Fitur '{attr.FeatureCode}' membutuhkan lisensi SAKA Prime (Enterprise Edition) yang valid."
                    });
                    return;
                }
            }
        }

        // 2. Server-side RBAC Permission Enforcement
        var permAttrs = endpoint.Metadata.GetOrderedMetadata<RequiresPermissionAttribute>();
        if (permAttrs.Count > 0)
        {
            if (!tenant.IsAuthenticated)
            {
                context.Response.StatusCode = StatusCodes.Status401Unauthorized;
                return;
            }

            foreach (var attr in permAttrs)
            {
                if (!tenant.HasPermission(attr.Permission))
                {
                    context.Response.StatusCode = StatusCodes.Status403Forbidden;
                    await context.Response.WriteAsJsonAsync(new
                    {
                        error = "PERMISSION_DENIED",
                        permission = attr.Permission,
                        message = $"Akses ditolak: izin '{attr.Permission}' diperlukan."
                    });
                    return;
                }
            }
        }

        await _next(context);
    }
}
