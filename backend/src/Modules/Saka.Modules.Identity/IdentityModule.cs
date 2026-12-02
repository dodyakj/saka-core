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
public sealed record UpdateUserRequest(string FullName, string Role, bool IsActive, List<Guid>? GroupIds);
public sealed record ModelAccessRuleInput(string ModelName, bool CanRead, bool CanWrite, bool CanCreate, bool CanDelete);
public sealed record SaveAccessGroupRequest(string Code, string Name, string Category, string PermissionsCsv, List<ModelAccessRuleInput> Rules, List<Guid>? UserIds);
public sealed record WebhookCheckRequest(string Url);
public sealed record UploadCheckRequest(string FileName);

public sealed class IdentityModule : ISakaModule
{
    public string Id => "saka.core.identity";
    public string Name => "Identity & Multi-Tenancy";
    public string Category => "Platform";
    public SakaEdition RequiredEdition => SakaEdition.Core;

    public void ConfigureServices(IServiceCollection services, IConfiguration configuration) { }

    private static string BuildJwt(User user, Guid companyId, Guid branchId, string effectivePermissions, IConfiguration cfg)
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
            new("permissions", effectivePermissions)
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

    private static async Task<string> ResolveEffectivePermissionsAsync(SakaDbContext db, User user, CancellationToken ct)
    {
        var perms = new HashSet<string>(
            user.PermissionsCsv.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries),
            StringComparer.OrdinalIgnoreCase);

        var groupIds = await db.UserGroups.Where(ug => ug.UserId == user.Id).Select(ug => ug.AccessGroupId).ToListAsync(ct);
        if (groupIds.Count > 0)
        {
            var groups = await db.AccessGroups.Include(g => g.Rules).Where(g => groupIds.Contains(g.Id)).ToListAsync(ct);
            foreach (var g in groups)
            {
                foreach (var p in g.PermissionsCsv.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
                    perms.Add(p);
                foreach (var r in g.Rules)
                {
                    if (r.CanRead) perms.Add($"{r.ModelName}.read");
                    if (r.CanWrite) perms.Add($"{r.ModelName}.write");
                    if (r.CanCreate) perms.Add($"{r.ModelName}.create");
                    if (r.CanDelete) perms.Add($"{r.ModelName}.delete");
                }
            }
        }
        return string.Join(",", perms);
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
            var effectivePerms = await ResolveEffectivePermissionsAsync(db, user, ct);
            var jwt = BuildJwt(user, company.Id, branch.Id, effectivePerms, cfg);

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

            var effectivePerms = await ResolveEffectivePermissionsAsync(db, user, ct);
            var jwt = BuildJwt(user, company.Id, branch.Id, effectivePerms, cfg);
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

            var branches = await db.Branches.Where(b => b.CompanyId == tenant.CompanyId).ToListAsync(ct);
            return Results.Ok(new { companies, branches });
        });

        identityGroup.MapPut("/companies/{id:guid}", async (Guid id, UpdateCompanyRequest req, ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            bool isSuper = string.Equals(tenant.Role, "SUPERADMIN", StringComparison.OrdinalIgnoreCase);
            bool isAdmin = isSuper || string.Equals(tenant.Role, "ADMIN", StringComparison.OrdinalIgnoreCase);
            // admins edit their own company; only SuperAdmin edits other tenants
            if (!isAdmin || (!isSuper && id != tenant.CompanyId)) return Results.Forbid();
            var c = await db.Companies.FirstOrDefaultAsync(x => x.Id == id, ct);
            if (c is null) return Results.NotFound();

            var error = CompanyProfile.Validate(req);
            if (error is not null) return Results.BadRequest(new { error });

            static string? T(string? v) => string.IsNullOrWhiteSpace(v) ? null : v.Trim();
            c.Name = req.Name.Trim();
            c.TaxId = T(req.TaxId);
            c.BaseCurrency = string.IsNullOrWhiteSpace(req.BaseCurrency) ? c.BaseCurrency : req.BaseCurrency.Trim().ToUpperInvariant();
            c.Street = T(req.Street); c.Street2 = T(req.Street2); c.City = T(req.City); c.State = T(req.State);
            c.Zip = T(req.Zip); c.Country = T(req.Country); c.Phone = T(req.Phone); c.Mobile = T(req.Mobile);
            c.Email = T(req.Email); c.Website = T(req.Website); c.CompanyRegistry = T(req.CompanyRegistry);
            c.ReportFooter = T(req.ReportFooter);
            if (req.Logo is not null) c.Logo = req.Logo.Length == 0 ? null : req.Logo; // "" removes the logo
            db.AuditLogs.Add(new AuditLog { CompanyId = c.Id, UserId = tenant.UserId, Action = "COMPANY_UPDATED", EntityName = "res.company", EntityId = c.Id.ToString(), Detail = c.Name });
            await db.SaveChangesAsync(ct);
            return Results.Ok(c);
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

        // === SUPERADMIN & ACCESS GROUPS MANAGEMENT ===
        var adminGroup = endpoints.MapGroup("/api/admin").RequireAuthorization().WithTags("SuperAdmin");

        adminGroup.MapGet("/overview", async (ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            bool isSuper = string.Equals(tenant.Role, "SUPERADMIN", StringComparison.OrdinalIgnoreCase);
            bool isAdmin = isSuper || string.Equals(tenant.Role, "ADMIN", StringComparison.OrdinalIgnoreCase);
            if (!isAdmin) return Results.Forbid();

            var companies = isSuper
                ? await db.Companies.OrderBy(c => c.Code).ToListAsync(ct)
                : await db.Companies.Where(c => c.Id == tenant.CompanyId).ToListAsync(ct);

            var usersQuery = isSuper ? db.Users : db.Users.Where(u => u.CompanyId == tenant.CompanyId);
            var usersList = await usersQuery.OrderBy(u => u.Email).ToListAsync(ct);
            var userGroupLinks = await db.UserGroups.ToListAsync(ct);

            var users = usersList.Select(u => new
            {
                u.Id,
                u.CompanyId,
                u.Email,
                u.FullName,
                u.Role,
                u.PermissionsCsv,
                u.IsActive,
                groupIds = userGroupLinks.Where(ug => ug.UserId == u.Id).Select(ug => ug.AccessGroupId).ToList()
            });

            var groups = await db.AccessGroups
                .Include(g => g.Rules)
                .Where(g => g.CompanyId == tenant.CompanyId)
                .OrderBy(g => g.Category)
                .ThenBy(g => g.Name)
                .ToListAsync(ct);

            var groupPayload = groups.Select(g => new
            {
                g.Id,
                g.Code,
                g.Name,
                g.Category,
                g.PermissionsCsv,
                g.IsSystem,
                rules = g.Rules.OrderBy(r => r.ModelName),
                userIds = userGroupLinks.Where(ug => ug.AccessGroupId == g.Id).Select(ug => ug.UserId).ToList()
            });

            var installedCount = await db.InstalledModules.CountAsync(m => m.CompanyId == tenant.CompanyId && m.IsInstalled, ct);

            return Results.Ok(new
            {
                isSuperAdmin = isSuper,
                companies,
                users,
                groups = groupPayload,
                installedModulesCount = installedCount
            });
        });

        adminGroup.MapPost("/users", async (CreateUserRequest req, ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            bool isSuper = string.Equals(tenant.Role, "SUPERADMIN", StringComparison.OrdinalIgnoreCase);
            bool isAdmin = isSuper || string.Equals(tenant.Role, "ADMIN", StringComparison.OrdinalIgnoreCase);
            if (!isAdmin) return Results.Forbid();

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
                "SALES_OFFICER" => "sales.order.read,sales.order.write,sales.order.delete,sales.delivery.post,invoicing.invoice.read,invoicing.invoice.write,inventory.stock.read,partners.read,partners.write,accounting.journal.read,ai.chat.use",
                "PURCHASE_OFFICER" => "purchase.order.read,purchase.order.write,purchase.order.delete,purchase.receipt.post,invoicing.invoice.read,invoicing.invoice.write,inventory.stock.read,partners.read,partners.write,accounting.journal.read,ai.chat.use",
                _ => "sales.order.read,purchase.order.read,inventory.stock.read,invoicing.invoice.read,accounting.journal.read,partners.read,ai.chat.use"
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
                Detail = $"Created user {newUser.Email} ({newUser.Role})"
            });
            await db.SaveChangesAsync(ct);

            return Results.Created($"/api/admin/users/{newUser.Id}", newUser);
        });

        adminGroup.MapPut("/users/{id:guid}", async (Guid id, UpdateUserRequest req, ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            bool isSuper = string.Equals(tenant.Role, "SUPERADMIN", StringComparison.OrdinalIgnoreCase);
            bool isAdmin = isSuper || string.Equals(tenant.Role, "ADMIN", StringComparison.OrdinalIgnoreCase);
            if (!isAdmin) return Results.Forbid();

            var user = await db.Users.FirstOrDefaultAsync(u => u.Id == id && (isSuper || u.CompanyId == tenant.CompanyId), ct);
            if (user is null) return Results.NotFound();

            if (string.Equals(req.Role, "SUPERADMIN", StringComparison.OrdinalIgnoreCase) && !isSuper)
                return Results.Json(new { error = "Hanya SuperAdmin yang dapat menetapkan role SUPERADMIN." }, statusCode: StatusCodes.Status403Forbidden);

            user.FullName = string.IsNullOrWhiteSpace(req.FullName) ? user.FullName : req.FullName.Trim();
            user.Role = string.IsNullOrWhiteSpace(req.Role) ? user.Role : req.Role.Trim().ToUpperInvariant();
            if (user.Id != tenant.UserId) user.IsActive = req.IsActive;

            if (req.GroupIds is not null)
            {
                var existingLinks = await db.UserGroups.Where(ug => ug.UserId == user.Id).ToListAsync(ct);
                db.UserGroups.RemoveRange(existingLinks);
                foreach (var gid in req.GroupIds.Distinct())
                    db.UserGroups.Add(new UserGroup { UserId = user.Id, AccessGroupId = gid });
            }

            await db.SaveChangesAsync(ct);
            return Results.Ok(new { user.Id, user.FullName, user.Role, user.IsActive });
        });

        adminGroup.MapDelete("/users/{id:guid}", async (Guid id, ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            bool isSuper = string.Equals(tenant.Role, "SUPERADMIN", StringComparison.OrdinalIgnoreCase);
            bool isAdmin = isSuper || string.Equals(tenant.Role, "ADMIN", StringComparison.OrdinalIgnoreCase);
            if (!isAdmin) return Results.Forbid();

            var user = await db.Users.FirstOrDefaultAsync(u => u.Id == id && (isSuper || u.CompanyId == tenant.CompanyId), ct);
            if (user is null) return Results.NotFound();
            if (user.Id == tenant.UserId) return Results.BadRequest(new { error = "Tidak dapat menghapus user yang sedang aktif login." });
            if (string.Equals(user.Role, "SUPERADMIN", StringComparison.OrdinalIgnoreCase) && !isSuper)
                return Results.Forbid();

            db.Users.Remove(user);
            await db.SaveChangesAsync(ct);
            return Results.Ok(new { message = "Pengguna berhasil dihapus." });
        });

        adminGroup.MapPost("/users/{id:guid}/toggle", async (Guid id, ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            bool isSuper = string.Equals(tenant.Role, "SUPERADMIN", StringComparison.OrdinalIgnoreCase);
            bool isAdmin = isSuper || string.Equals(tenant.Role, "ADMIN", StringComparison.OrdinalIgnoreCase);
            if (!isAdmin) return Results.Forbid();

            var user = await db.Users.FirstOrDefaultAsync(u => u.Id == id && (isSuper || u.CompanyId == tenant.CompanyId), ct);
            if (user is null) return Results.NotFound();
            if (user.Id == tenant.UserId) return Results.BadRequest(new { error = "Tidak dapat menonaktifkan akun yang sedang aktif." });

            user.IsActive = !user.IsActive;
            await db.SaveChangesAsync(ct);
            return Results.Ok(new { user.Id, user.IsActive });
        });

        // === ACCESS GROUPS & MODEL ACCESS RIGHTS CRUD (ir.model.access) ===
        adminGroup.MapPost("/groups", async (SaveAccessGroupRequest req, ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            bool isAdmin = string.Equals(tenant.Role, "SUPERADMIN", StringComparison.OrdinalIgnoreCase) ||
                           string.Equals(tenant.Role, "ADMIN", StringComparison.OrdinalIgnoreCase);
            if (!isAdmin) return Results.Forbid();

            if (string.IsNullOrWhiteSpace(req.Code) || string.IsNullOrWhiteSpace(req.Name))
                return Results.BadRequest(new { error = "Kode dan Nama Access Group wajib diisi." });

            var gid = Guid.CreateVersion7();
            var group = new AccessGroup
            {
                Id = gid,
                CompanyId = tenant.CompanyId,
                Code = req.Code.Trim().ToUpperInvariant(),
                Name = req.Name.Trim(),
                Category = string.IsNullOrWhiteSpace(req.Category) ? "Operations" : req.Category.Trim(),
                PermissionsCsv = req.PermissionsCsv?.Trim() ?? "",
                IsSystem = false,
                Rules = (req.Rules ?? []).Select(r => new ModelAccessRule
                {
                    AccessGroupId = gid,
                    ModelName = r.ModelName.Trim(),
                    CanRead = r.CanRead,
                    CanWrite = r.CanWrite,
                    CanCreate = r.CanCreate,
                    CanDelete = r.CanDelete
                }).ToList()
            };
            db.AccessGroups.Add(group);

            if (req.UserIds is not null)
            {
                foreach (var uid in req.UserIds.Distinct())
                    db.UserGroups.Add(new UserGroup { UserId = uid, AccessGroupId = gid });
            }

            await db.SaveChangesAsync(ct);
            return Results.Created($"/api/admin/groups/{group.Id}", group);
        });

        adminGroup.MapPut("/groups/{id:guid}", async (Guid id, SaveAccessGroupRequest req, ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            bool isAdmin = string.Equals(tenant.Role, "SUPERADMIN", StringComparison.OrdinalIgnoreCase) ||
                           string.Equals(tenant.Role, "ADMIN", StringComparison.OrdinalIgnoreCase);
            if (!isAdmin) return Results.Forbid();

            var group = await db.AccessGroups.Include(g => g.Rules).FirstOrDefaultAsync(g => g.Id == id && g.CompanyId == tenant.CompanyId, ct);
            if (group is null) return Results.NotFound();

            group.Name = string.IsNullOrWhiteSpace(req.Name) ? group.Name : req.Name.Trim();
            group.Category = string.IsNullOrWhiteSpace(req.Category) ? group.Category : req.Category.Trim();
            group.PermissionsCsv = req.PermissionsCsv ?? group.PermissionsCsv;

            db.ModelAccessRules.RemoveRange(group.Rules);
            foreach (var r in req.Rules ?? [])
            {
                db.ModelAccessRules.Add(new ModelAccessRule
                {
                    AccessGroupId = group.Id,
                    ModelName = r.ModelName.Trim(),
                    CanRead = r.CanRead,
                    CanWrite = r.CanWrite,
                    CanCreate = r.CanCreate,
                    CanDelete = r.CanDelete
                });
            }

            if (req.UserIds is not null)
            {
                var oldLinks = await db.UserGroups.Where(ug => ug.AccessGroupId == group.Id).ToListAsync(ct);
                db.UserGroups.RemoveRange(oldLinks);
                foreach (var uid in req.UserIds.Distinct())
                    db.UserGroups.Add(new UserGroup { UserId = uid, AccessGroupId = group.Id });
            }

            db.AuditLogs.Add(new AuditLog
            {
                CompanyId = tenant.CompanyId,
                UserId = tenant.UserId,
                Action = "ACCESS_GROUP_UPDATED",
                EntityName = "AccessGroup",
                EntityId = group.Id.ToString(),
                Detail = $"Updated Access Group {group.Code} ({group.Name})"
            });

            await db.SaveChangesAsync(ct);
            return Results.Ok(group);
        });

        adminGroup.MapDelete("/groups/{id:guid}", async (Guid id, ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            bool isAdmin = string.Equals(tenant.Role, "SUPERADMIN", StringComparison.OrdinalIgnoreCase) ||
                           string.Equals(tenant.Role, "ADMIN", StringComparison.OrdinalIgnoreCase);
            if (!isAdmin) return Results.Forbid();

            var group = await db.AccessGroups.FirstOrDefaultAsync(g => g.Id == id && g.CompanyId == tenant.CompanyId, ct);
            if (group is null) return Results.NotFound();
            if (group.IsSystem) return Results.BadRequest(new { error = "Access Group sistem bawaan tidak dapat dihapus." });

            db.AccessGroups.Remove(group);
            await db.SaveChangesAsync(ct);
            return Results.Ok(new { message = "Access Group berhasil dihapus." });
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

public sealed record UpdateCompanyRequest(
    string Name, string? TaxId, string? BaseCurrency, string? Street, string? Street2, string? City, string? State, string? Zip,
    string? Country, string? Phone, string? Mobile, string? Email, string? Website, string? CompanyRegistry, string? ReportFooter, string? Logo);

public static class CompanyProfile
{
    public const int MaxLogoChars = 400_000; // ≈ 300 KB image as base64

    private static readonly System.Text.RegularExpressions.Regex LogoRx =
        new(@"^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$", System.Text.RegularExpressions.RegexOptions.Compiled);

    public static string? Validate(UpdateCompanyRequest r)
    {
        if (string.IsNullOrWhiteSpace(r.Name)) return "Nama perusahaan wajib diisi.";
        if (r.Name.Length > 200) return "Nama perusahaan terlalu panjang.";
        foreach (var (label, v, max) in new[] { ("NPWP", r.TaxId, 40), ("Street", r.Street, 200), ("Street 2", r.Street2, 200), ("City", r.City, 100),
                     ("State", r.State, 100), ("ZIP", r.Zip, 20), ("Country", r.Country, 100), ("Phone", r.Phone, 40), ("Mobile", r.Mobile, 40),
                     ("Email", r.Email, 200), ("Website", r.Website, 200), ("Company ID", r.CompanyRegistry, 60), ("Report Footer", r.ReportFooter, 1000) })
            if (v?.Length > max) return $"{label} terlalu panjang (maks {max}).";
        if (!string.IsNullOrWhiteSpace(r.Email) && !System.Net.Mail.MailAddress.TryCreate(r.Email.Trim(), out _)) return "Format email tidak valid.";
        if (!string.IsNullOrWhiteSpace(r.Website) && !(Uri.TryCreate(r.Website.Trim(), UriKind.Absolute, out var u) && (u.Scheme == "https" || u.Scheme == "http")))
            return "Website harus berupa URL http(s).";
        if (!string.IsNullOrEmpty(r.Logo))
        {
            if (r.Logo.Length > MaxLogoChars) return "Logo terlalu besar (maks ±300 KB).";
            if (!LogoRx.IsMatch(r.Logo)) return "Logo harus gambar PNG, JPEG, atau WebP.";
        }
        if (!string.IsNullOrWhiteSpace(r.BaseCurrency) && !System.Text.RegularExpressions.Regex.IsMatch(r.BaseCurrency.Trim(), "^[A-Za-z]{3}$"))
            return "Currency harus kode 3 huruf, mis. IDR.";
        return null;
    }
}
