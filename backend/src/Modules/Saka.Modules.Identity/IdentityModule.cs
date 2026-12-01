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
public sealed record SwitchCompanyRequest(Guid CompanyId);
public sealed record CreateUserRequest(string Email, string FullName, string Password, string Role, Guid? CompanyId);
public sealed record WebhookCheckRequest(string Url);
public sealed record UploadCheckRequest(string FileName);

public sealed class IdentityModule : ISakaModule
{
    public string Id => "saka.core.identity";
    public string Name => "Identity & Multi-Tenancy";
    public string Category => "Platform";
    public SakaEdition RequiredEdition => SakaEdition.Core;

    public void ConfigureServices(IServiceCollection services, IConfiguration configuration) { }

    private static string BuildJwt(User user, Guid companyId, Guid branchId, IConfiguration cfg)
    {
        var secret = cfg["Jwt:Secret"] ?? "SAKA_DEV_JWT_SECRET_KEY_MINIMUM_64_CHARACTERS_FOR_LOCAL_DEV_ONLY_2026!";
        var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(secret));
        var creds = new SigningCredentials(key, SecurityAlgorithms.HmacSha256);

        var claims = new List<Claim>
        {
            new(JwtRegisteredClaimNames.Sub, user.Id.ToString()),
            new(JwtRegisteredClaimNames.Email, user.Email),
            new("name", user.FullName),
            new("company_id", companyId.ToString()),
            new("branch_id", branchId.ToString()),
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
        return new JwtSecurityTokenHandler().WriteToken(token);
    }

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
            var jwt = BuildJwt(user, company.Id, branch.Id, cfg);

            db.AuditLogs.Add(new AuditLog
            {
                CompanyId = user.CompanyId,
                UserId = user.Id,
                Action = "USER_LOGIN",
                EntityName = "User",
                EntityId = user.Id.ToString(),
                Detail = $"Login web session for {user.Email} ({user.Role})"
            });
            await db.SaveChangesAsync(ct);

            return Results.Ok(new
            {
                accessToken = jwt,
                expiresInSeconds = 28800,
                user = new
                {
                    user.Id,
                    user.Email,
                    user.FullName,
                    user.Role,
                    isSuperAdmin = string.Equals(user.Role, "SUPERADMIN", StringComparison.OrdinalIgnoreCase),
                    companyId = company.Id,
                    companyCode = company.Code,
                    companyName = company.Name,
                    branchId = branch.Id,
                    branchName = branch.Name
                }
            });
        }).RequireRateLimiting("auth");

        authGroup.MapPost("/switch-company", async (SwitchCompanyRequest req, ITenantContext tenant, SakaDbContext db, IConfiguration cfg, CancellationToken ct) =>
        {
            if (!string.Equals(tenant.Role, "SUPERADMIN", StringComparison.OrdinalIgnoreCase))
                return Results.Json(new { error = "SUPERADMIN_REQUIRED", message = "Hanya SuperAdmin yang dapat berpindah perusahaan lintas tenant." }, statusCode: StatusCodes.Status403Forbidden);

            var user = await db.Users.FirstOrDefaultAsync(u => u.Id == tenant.UserId && u.IsActive, ct);
            if (user is null) return Results.Unauthorized();

            var company = await db.Companies.FirstOrDefaultAsync(c => c.Id == req.CompanyId, ct);
            if (company is null) return Results.NotFound(new { error = "Perusahaan tidak ditemukan." });

            var branch = await db.Branches.FirstOrDefaultAsync(b => b.CompanyId == company.Id, ct);
            if (branch is null) return Results.BadRequest(new { error = "Perusahaan belum memiliki cabang aktif." });

            var jwt = BuildJwt(user, company.Id, branch.Id, cfg);
            db.AuditLogs.Add(new AuditLog
            {
                CompanyId = company.Id,
                UserId = user.Id,
                Action = "SUPERADMIN_SWITCH_COMPANY",
                EntityName = "Company",
                EntityId = company.Id.ToString(),
                Detail = $"SuperAdmin switched active context to {company.Code}"
            });
            await db.SaveChangesAsync(ct);

            return Results.Ok(new
            {
                accessToken = jwt,
                expiresInSeconds = 28800,
                user = new
                {
                    user.Id,
                    user.Email,
                    user.FullName,
                    user.Role,
                    isSuperAdmin = true,
                    companyId = company.Id,
                    companyCode = company.Code,
                    companyName = company.Name,
                    branchId = branch.Id,
                    branchName = branch.Name
                }
            });
        }).RequireAuthorization();

        authGroup.MapGet("/me", async (ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            if (!tenant.IsAuthenticated)
                return Results.Unauthorized();

            var user = await db.Users.FirstOrDefaultAsync(u => u.Id == tenant.UserId, ct);
            if (user is null) return Results.Unauthorized();

            var company = await db.Companies.FirstAsync(c => c.Id == tenant.CompanyId, ct);
            var branch = await db.Branches.FirstAsync(b => b.Id == tenant.BranchId, ct);

            return Results.Ok(new
            {
                user.Id,
                user.Email,
                user.FullName,
                user.Role,
                isSuperAdmin = string.Equals(user.Role, "SUPERADMIN", StringComparison.OrdinalIgnoreCase),
                permissions = tenant.Permissions,
                company = new { company.Id, company.Code, company.Name, company.BaseCurrency },
                branch = new { branch.Id, branch.Code, branch.Name }
            });
        }).RequireAuthorization();

        var identityGroup = endpoints.MapGroup("/api/identity").RequireAuthorization().WithTags("Identity");

        identityGroup.MapGet("/companies", async (ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            bool isSuper = string.Equals(tenant.Role, "SUPERADMIN", StringComparison.OrdinalIgnoreCase);
            var companies = isSuper
                ? await db.Companies.OrderBy(c => c.Code).ToListAsync(ct)
                : await db.Companies.Where(c => c.Id == tenant.CompanyId).ToListAsync(ct);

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

        // === SUPERADMIN MANAGEMENT ENDPOINTS ===
        var adminGroup = endpoints.MapGroup("/api/admin").RequireAuthorization().WithTags("SuperAdmin");

        adminGroup.MapGet("/overview", async (ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            bool isSuper = string.Equals(tenant.Role, "SUPERADMIN", StringComparison.OrdinalIgnoreCase);
            if (!isSuper && !string.Equals(tenant.Role, "ADMIN", StringComparison.OrdinalIgnoreCase))
                return Results.Forbid();

            var companies = isSuper
                ? await db.Companies.OrderBy(c => c.Code).ToListAsync(ct)
                : await db.Companies.Where(c => c.Id == tenant.CompanyId).ToListAsync(ct);

            var usersQuery = isSuper
                ? db.Users
                : db.Users.Where(u => u.CompanyId == tenant.CompanyId);

            var users = await usersQuery
                .OrderBy(u => u.Email)
                .Select(u => new
                {
                    u.Id,
                    u.CompanyId,
                    u.Email,
                    u.FullName,
                    u.Role,
                    u.PermissionsCsv,
                    u.IsActive
                })
                .ToListAsync(ct);

            var installedCount = await db.InstalledModules.CountAsync(m => m.CompanyId == tenant.CompanyId && m.IsInstalled, ct);

            return Results.Ok(new
            {
                isSuperAdmin = isSuper,
                companies,
                users,
                installedModulesCount = installedCount
            });
        });

        adminGroup.MapPost("/users", async (CreateUserRequest req, ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            bool isSuper = string.Equals(tenant.Role, "SUPERADMIN", StringComparison.OrdinalIgnoreCase);
            if (!isSuper && !string.Equals(tenant.Role, "ADMIN", StringComparison.OrdinalIgnoreCase))
                return Results.Forbid();

            if (string.IsNullOrWhiteSpace(req.Email) || string.IsNullOrWhiteSpace(req.Password) || string.IsNullOrWhiteSpace(req.FullName))
                return Results.BadRequest(new { error = "Email, Nama Lengkap, dan Password wajib diisi." });

            var normalizedEmail = req.Email.Trim().ToLowerInvariant();
            if (await db.Users.AnyAsync(u => u.Email.ToLower() == normalizedEmail, ct))
                return Results.Conflict(new { error = $"Email '{normalizedEmail}' sudah terdaftar." });

            var targetCompanyId = isSuper && req.CompanyId.HasValue ? req.CompanyId.Value : tenant.CompanyId;
            var branch = await db.Branches.FirstOrDefaultAsync(b => b.CompanyId == targetCompanyId, ct);
            if (branch is null) return Results.BadRequest(new { error = "Perusahaan target tidak valid." });

            string requestedRole = string.IsNullOrWhiteSpace(req.Role) ? "USER" : req.Role.Trim().ToUpperInvariant();
            if (requestedRole == "SUPERADMIN" && !isSuper)
                return Results.Json(new { error = "Hanya SuperAdmin yang dapat membuat akun SuperAdmin." }, statusCode: StatusCodes.Status403Forbidden);

            string perms = requestedRole switch
            {
                "SUPERADMIN" or "ADMIN" => "*",
                "SALES_OFFICER" => "sales.order.read,sales.order.write,sales.delivery.post,inventory.stock.read,partners.read,partners.write,accounting.journal.read",
                "PURCHASE_OFFICER" => "purchase.order.read,purchase.order.write,purchase.receipt.post,inventory.stock.read,partners.read,partners.write,accounting.journal.read",
                _ => "sales.order.read,purchase.order.read,inventory.stock.read,accounting.journal.read,partners.read"
            };

            var newUser = new User
            {
                CompanyId = targetCompanyId,
                DefaultBranchId = branch.Id,
                Email = normalizedEmail,
                FullName = req.FullName.Trim(),
                Role = requestedRole,
                PermissionsCsv = perms,
                PasswordHash = SakaPasswordHasher.HashPassword(req.Password),
                IsActive = true
            };

            db.Users.Add(newUser);
            db.AuditLogs.Add(new AuditLog
            {
                CompanyId = targetCompanyId,
                UserId = tenant.UserId,
                Action = "USER_CREATED",
                EntityName = "User",
                EntityId = newUser.Id.ToString(),
                Detail = $"Created user {newUser.Email} with role {newUser.Role}"
            });
            await db.SaveChangesAsync(ct);

            return Results.Created($"/api/admin/users/{newUser.Id}", new
            {
                newUser.Id,
                newUser.CompanyId,
                newUser.Email,
                newUser.FullName,
                newUser.Role,
                newUser.IsActive
            });
        });

        adminGroup.MapPost("/users/{id:guid}/toggle", async (Guid id, ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            bool isSuper = string.Equals(tenant.Role, "SUPERADMIN", StringComparison.OrdinalIgnoreCase);
            if (!isSuper && !string.Equals(tenant.Role, "ADMIN", StringComparison.OrdinalIgnoreCase))
                return Results.Forbid();

            var user = await db.Users.FirstOrDefaultAsync(u => u.Id == id && (isSuper || u.CompanyId == tenant.CompanyId), ct);
            if (user is null) return Results.NotFound();
            if (user.Id == tenant.UserId) return Results.BadRequest(new { error = "Tidak dapat menonaktifkan akun yang sedang aktif." });

            user.IsActive = !user.IsActive;
            await db.SaveChangesAsync(ct);
            return Results.Ok(new { user.Id, user.IsActive });
        });

        // Security endpoints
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
            bool isAdmin = string.Equals(tenant.Role, "ADMIN", StringComparison.OrdinalIgnoreCase) ||
                           string.Equals(tenant.Role, "SUPERADMIN", StringComparison.OrdinalIgnoreCase);
            var (allowed, reason) = SafeFileUploadValidator.Validate(req.FileName, isAdmin);
            return allowed
                ? Results.Ok(new { allowed = true, reason })
                : Results.BadRequest(new { allowed = false, error = "UPLOAD_BLOCKED", reason });
        }).RequireAuthorization();
    }
}
