using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.IdentityModel.Tokens;
using Saka.Core.Infrastructure.Persistence;
using Saka.SharedKernel.Licensing;
using Saka.SharedKernel.Modules;
using Saka.SharedKernel.Security;

namespace Saka.Modules.Identity;

public sealed record LoginRequest(string Email, string Password);
public sealed record WebhookCheckRequest(string Url);
public sealed record UploadCheckRequest(string FileName);

public sealed class IdentityModule : ISakaModule
{
    public string Id => "saka.core.identity";
    public string Name => "Identity & Multi-Tenancy";
    public string Category => "Platform";
    public SakaEdition RequiredEdition => SakaEdition.Core;

    public void ConfigureServices(IServiceCollection services, IConfiguration configuration) { }

    public void MapEndpoints(IEndpointRouteBuilder endpoints)
    {
        var authGroup = endpoints.MapGroup("/api/auth").WithTags("Identity");

        authGroup.MapPost("/login", async (LoginRequest req, SakaDbContext db, IConfiguration cfg, CancellationToken ct) =>
        {
            if (string.IsNullOrWhiteSpace(req.Email) || string.IsNullOrWhiteSpace(req.Password))
                return Results.BadRequest(new { error = "Email dan password wajib diisi." });

            var normalizedEmail = req.Email.Trim().ToLowerInvariant();
            var user = await db.Users.FirstOrDefaultAsync(u => u.Email.ToLower() == normalizedEmail && u.IsActive, ct);
            if (user is null || !SakaPasswordHasher.VerifyPassword(req.Password, user.PasswordHash))
                return Results.Unauthorized();

            var company = await db.Companies.FirstAsync(c => c.Id == user.CompanyId, ct);
            var branch = await db.Branches.FirstAsync(b => b.Id == user.DefaultBranchId, ct);

            var secret = cfg["Jwt:Secret"] ?? "SAKA_DEV_JWT_SECRET_KEY_MINIMUM_64_CHARACTERS_FOR_LOCAL_DEV_ONLY_2026!";
            var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(secret));
            var creds = new SigningCredentials(key, SecurityAlgorithms.HmacSha256);

            var claims = new List<Claim>
            {
                new(JwtRegisteredClaimNames.Sub, user.Id.ToString()),
                new(JwtRegisteredClaimNames.Email, user.Email),
                new("name", user.FullName),
                new("company_id", user.CompanyId.ToString()),
                new("branch_id", user.DefaultBranchId.ToString()),
                new(ClaimTypes.Role, user.Role),
                new("permissions", user.PermissionsCsv)
            };

            var token = new JwtSecurityToken(
                issuer: cfg["Jwt:Issuer"] ?? "saka-core",
                audience: cfg["Jwt:Audience"] ?? "saka-web",
                claims: claims,
                expires: DateTime.UtcNow.AddHours(8),
                signingCredentials: creds
            );

            db.AuditLogs.Add(new AuditLog
            {
                CompanyId = user.CompanyId,
                UserId = user.Id,
                Action = "USER_LOGIN",
                EntityName = "User",
                EntityId = user.Id.ToString(),
                Detail = $"Login web session for {user.Email}"
            });
            await db.SaveChangesAsync(ct);

            return Results.Ok(new
            {
                accessToken = new JwtSecurityTokenHandler().WriteToken(token),
                expiresInSeconds = 28800,
                user = new
                {
                    user.Id,
                    user.Email,
                    user.FullName,
                    user.Role,
                    companyId = company.Id,
                    companyCode = company.Code,
                    companyName = company.Name,
                    branchId = branch.Id,
                    branchName = branch.Name
                }
            });
        }).RequireRateLimiting("auth");

        authGroup.MapGet("/me", async (ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            if (!tenant.IsAuthenticated)
                return Results.Unauthorized();

            var user = await db.Users.FirstOrDefaultAsync(u => u.Id == tenant.UserId && u.CompanyId == tenant.CompanyId, ct);
            if (user is null) return Results.Unauthorized();

            var company = await db.Companies.FirstAsync(c => c.Id == tenant.CompanyId, ct);
            var branch = await db.Branches.FirstAsync(b => b.Id == tenant.BranchId, ct);

            return Results.Ok(new
            {
                user.Id,
                user.Email,
                user.FullName,
                user.Role,
                permissions = tenant.Permissions,
                company = new { company.Id, company.Code, company.Name, company.BaseCurrency },
                branch = new { branch.Id, branch.Code, branch.Name }
            });
        }).RequireAuthorization();

        var identityGroup = endpoints.MapGroup("/api/identity").RequireAuthorization().WithTags("Identity");

        identityGroup.MapGet("/companies", async (ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            // Isolasi multi-tenant ketat: user hanya melihat company miliknya sendiri
            var companies = await db.Companies
                .Where(c => c.Id == tenant.CompanyId)
                .ToListAsync(ct);
            var branches = await db.Branches
                .Where(b => b.CompanyId == tenant.CompanyId)
                .ToListAsync(ct);
            return Results.Ok(new { companies, branches });
        });

        identityGroup.MapGet("/audit-logs", async (ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            var logs = await db.AuditLogs
                .Where(a => a.CompanyId == tenant.CompanyId)
                .OrderByDescending(a => a.CreatedAt)
                .Take(50)
                .ToListAsync(ct);
            return Results.Ok(logs);
        }).WithMetadata(new RequiresPermissionAttribute("audit.read"));

        // Endpoint pengujian/validasi keamanan (SSRF & File Upload policy)
        var secGroup = endpoints.MapGroup("/api/security").WithTags("Security");

        secGroup.MapGet("/policy", () => Results.Ok(SecurityPolicyCatalog.GetReportPolicy()));

        secGroup.MapPost("/validate-webhook", (WebhookCheckRequest req) =>
        {
            var (isSafe, reason) = SsrfGuard.ValidateOutboundUrl(req.Url);
            return isSafe
                ? Results.Ok(new { allowed = true, reason })
                : Results.BadRequest(new { allowed = false, error = "SSRF_BLOCKED", reason });
        }).RequireAuthorization();

        secGroup.MapPost("/validate-upload", (UploadCheckRequest req, ITenantContext tenant) =>
        {
            bool isAdmin = string.Equals(tenant.Role, "ADMIN", StringComparison.OrdinalIgnoreCase);
            var (allowed, reason) = SafeFileUploadValidator.Validate(req.FileName, isAdmin);
            return allowed
                ? Results.Ok(new { allowed = true, reason })
                : Results.BadRequest(new { allowed = false, error = "UPLOAD_BLOCKED", reason });
        }).RequireAuthorization();
    }
}
