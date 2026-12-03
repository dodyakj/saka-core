using System.Text;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using Saka.Core.Api.Plugins;
using Saka.Core.Api.Security;
using Saka.Core.Infrastructure.Persistence;
using Saka.Core.Infrastructure.Security;
using Saka.Modules.Accounting;
using Saka.Modules.AiChat;
using Saka.Modules.Attachments;
using Saka.Modules.Base;
using Saka.Modules.Commercial;
using Saka.Modules.Identity;
using Saka.Modules.Inventory;
using Saka.SharedKernel.Licensing;
using Saka.SharedKernel.Modules;
using Saka.SharedKernel.Security;

namespace Saka.Core.Api;

public sealed record LicenseActivateRequest(string LicenseContent);

public sealed class Program
{
    public static async Task Main(string[] args)
    {
        SakaSecrets.LoadDotEnv(Directory.GetCurrentDirectory());
        var builder = WebApplication.CreateBuilder(args);

        // 1. Multi-Database Manager & Dynamic DbContext Resolver
        builder.Services.AddHttpContextAccessor();

        var dbProvider = builder.Configuration["Database:Provider"] ?? "Sqlite";
        var connStr = builder.Configuration.GetConnectionString("DefaultConnection");
        var explicitSqlitePath = builder.Configuration["Database:SqlitePath"];
        var databasesDirCfg = builder.Configuration["Database:DatabasesDirectory"] ?? "databases";
        var databasesDir = Path.IsPathRooted(databasesDirCfg)
            ? databasesDirCfg
            : Path.Combine(builder.Environment.ContentRootPath, databasesDirCfg);
        var masterPassword = builder.Configuration["Database:MasterPassword"] is { Length: > 0 } cfgMaster ? cfgMaster : SakaSecrets.GetSecret("SAKA_DB_MASTER_PASSWORD");

        builder.Services.AddSingleton<IDatabaseManagerService>(sp =>
        {
            var accessor = sp.GetRequiredService<IHttpContextAccessor>();
            return new SqliteDatabaseManagerService(
                databasesDir,
                masterPassword,
                () =>
                {
                    var ctx = accessor.HttpContext;
                    if (ctx is null) return "saka_demo";
                    var header = ctx.Request.Headers["X-Saka-Db"].FirstOrDefault();
                    if (!string.IsNullOrWhiteSpace(header)) return header;
                    var cookie = ctx.Request.Cookies["saka_db"];
                    return cookie;
                });
        });

        builder.Services.AddDbContext<SakaDbContext>((sp, opts) =>
        {
            // field tracking → chatter (author = the signed-in user; background jobs have none)
            opts.AddInterceptors(new ProductMasterSyncInterceptor());
            opts.AddInterceptors(new TrackingInterceptor(() =>
            {
                try
                {
                    var t = sp.GetService<Saka.SharedKernel.Security.ITenantContext>();
                    return (t is { IsAuthenticated: true } && t.UserId != Guid.Empty ? t.UserId : null, null);
                }
                catch (Exception) { return (null, null); }
            }));
            if (string.Equals(dbProvider, "Postgres", StringComparison.OrdinalIgnoreCase) && !string.IsNullOrWhiteSpace(connStr))
            {
                opts.UseNpgsql(connStr);
            }
            else if (!string.IsNullOrWhiteSpace(explicitSqlitePath) && explicitSqlitePath != "saka-core-dev.db")
            {
                opts.UseSqlite($"Data Source={explicitSqlitePath}");
            }
            else
            {
                var dbMgr = sp.GetRequiredService<IDatabaseManagerService>();
                opts.UseSqlite(dbMgr.GetSqliteConnectionString());
            }
        });

        // 2. RSA Licensing Service (Public Key Only in Core!)
        var pubKeyConfig = builder.Configuration["Licensing:PublicKeyPath"] ?? "keys/saka-prime-public.pem";
        var pubKeyFullPath = Path.IsPathRooted(pubKeyConfig)
            ? pubKeyConfig
            : Path.Combine(AppContext.BaseDirectory, pubKeyConfig);
        if (!File.Exists(pubKeyFullPath))
            pubKeyFullPath = Path.Combine(builder.Environment.ContentRootPath, pubKeyConfig);

        var publicKeyPem = File.Exists(pubKeyFullPath)
            ? File.ReadAllText(pubKeyFullPath)
            : string.Empty;

        var licPathConfig = builder.Configuration["Licensing:LicenseFilePath"] ?? "saka-prime.lic";
        var licFullPath = Path.IsPathRooted(licPathConfig)
            ? licPathConfig
            : Path.Combine(builder.Environment.ContentRootPath, licPathConfig);

        builder.Services.AddSingleton<ILicenseService>(_ => new RsaLicenseService(publicKeyPem, licFullPath));

        // 3. Authentication & Security Context
        builder.Services.AddScoped<ITenantContext, HttpTenantContext>();
        builder.Services.AddScoped<IModuleStateService, ModuleStateService>();

        var jwtSecret = builder.Configuration["Jwt:Secret"] ?? "SAKA_DEV_JWT_SECRET_KEY_MINIMUM_64_CHARACTERS_FOR_LOCAL_DEV_ONLY_2026!";
        builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
            .AddJwtBearer(options =>
            {
                options.TokenValidationParameters = new TokenValidationParameters
                {
                    ValidateIssuer = true,
                    ValidateAudience = true,
                    ValidateLifetime = true,
                    ValidateIssuerSigningKey = true,
                    ValidIssuer = builder.Configuration["Jwt:Issuer"] ?? "saka-core",
                    ValidAudience = builder.Configuration["Jwt:Audience"] ?? "saka-web",
                    IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtSecret))
                };
            });
        builder.Services.AddAuthorization();

        builder.Services.AddRateLimiter(options =>
        {
            options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            options.AddFixedWindowLimiter("auth", limiter =>
            {
                limiter.PermitLimit = 30;
                limiter.Window = TimeSpan.FromMinutes(1);
                limiter.QueueLimit = 0;
            });
        });

        builder.Services.AddCors(options =>
        {
            options.AddDefaultPolicy(policy =>
                policy.WithOrigins("http://localhost:5173", "http://127.0.0.1:5173", "http://localhost:5080")
                      .AllowAnyHeader()
                      .AllowAnyMethod()
                      .AllowCredentials());
        });

        // 4. Register Core Modules + Discover External Plugin Assemblies (saka-prime / addons)
        var pluginRegistry = new PluginRegistry();
        pluginRegistry.Modules.AddRange(new ISakaModule[]
        {
            new IdentityModule(),
            new InventoryModule(),
            new AccountingModule(),
            new CommercialModule(),
            new AiChatModule(),
            new AttachmentsModule(),
            new BaseOrmModule(),
            new Saka.Modules.Manufacturing.ManufacturingModule()
        });

        var pluginsDirCfg = builder.Configuration["Plugins:Directory"] ?? "plugins";
        var pluginsFullDir = Path.IsPathRooted(pluginsDirCfg)
            ? pluginsDirCfg
            : Path.Combine(builder.Environment.ContentRootPath, pluginsDirCfg);

        foreach (var externalModule in PluginRegistry.DiscoverExternalPlugins(pluginsFullDir))
        {
            if (pluginRegistry.Modules.All(m => m.Id != externalModule.Id))
                pluginRegistry.Modules.Add(externalModule);
        }

        foreach (var module in pluginRegistry.Modules)
        {
            module.ConfigureServices(builder.Services, builder.Configuration);
        }
        builder.Services.AddSingleton(pluginRegistry);

        var app = builder.Build();

        // 5. Database at startup.
        //    Managed SQLite databases: upgrade/seed the active one when it exists. With no database at all the
        //    web client shows "Create Database" — unless SAKA_AUTO_DEMO_DB=true creates saka_demo automatically.
        var usesDbManager = !(string.Equals(dbProvider, "Postgres", StringComparison.OrdinalIgnoreCase) && !string.IsNullOrWhiteSpace(connStr))
                            && (string.IsNullOrWhiteSpace(explicitSqlitePath) || explicitSqlitePath == "saka-core-dev.db");
        var autoDemo = string.Equals(builder.Configuration["SAKA_AUTO_DEMO_DB"] ?? Environment.GetEnvironmentVariable("SAKA_AUTO_DEMO_DB"), "true", StringComparison.OrdinalIgnoreCase);
        var dbManager = app.Services.GetRequiredService<IDatabaseManagerService>();
        if (!usesDbManager || dbManager.HasAnyDatabase || autoDemo)
        {
            using var scope = app.Services.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<SakaDbContext>();
            await DatabaseSeeder.SeedAsync(db);
        }

        // 6. Security & Exception Middleware
        app.UseExceptionHandler(errApp =>
        {
            errApp.Run(async context =>
            {
                var ex = context.Features.Get<IExceptionHandlerFeature>()?.Error;
                context.Response.StatusCode = ex is InvalidOperationException or ArgumentException
                    ? StatusCodes.Status400BadRequest
                    : StatusCodes.Status500InternalServerError;
                context.Response.ContentType = "application/json";
                var message = ex is InvalidOperationException or ArgumentException
                    ? ex.Message
                    : "Terjadi kesalahan internal pada server SAKA ERP.";
                await context.Response.WriteAsJsonAsync(new { error = message });
            });
        });

        app.UseMiddleware<SecurityHeadersMiddleware>();
        app.UseDefaultFiles();
        app.UseStaticFiles();
        app.UseCors();
        // No database yet: only the database manager endpoints work (the client shows "Create Database")
        if (usesDbManager)
        {
            app.Use(async (ctx, next) =>
            {
                var path = ctx.Request.Path;
                if (path.StartsWithSegments("/api") && !dbManager.HasAnyDatabase
                    && !path.StartsWithSegments("/api/databases") && !path.StartsWithSegments("/api/health")
                    && !path.StartsWithSegments("/api/branding"))
                {
                    ctx.Response.StatusCode = StatusCodes.Status503ServiceUnavailable;
                    await ctx.Response.WriteAsJsonAsync(new { error = "Belum ada database. Buat database terlebih dahulu.", code = "no_database" });
                    return;
                }
                await next();
            });
        }

        app.UseRateLimiter();
        app.UseAuthentication();
        app.UseAuthorization();
        app.UseMiddleware<SakaSecurityGateMiddleware>();

        // 7. System, Database Manager (/web/database/manager), Apps Store & Debug Info
        app.MapGet("/api/health", (ILicenseService lic, PluginRegistry reg, IDatabaseManagerService dbMgr) => Results.Ok(new
        {
            status = "healthy",
            service = "SAKA ERP Core API",
            version = "SAKABETA0.1",
            activeDatabase = dbMgr.ActiveDatabase,
            edition = lic.CurrentEdition.ToString().ToUpperInvariant(),
            primePluginLoaded = reg.PrimePluginLoaded,
            timestamp = DateTimeOffset.UtcNow
        }));

        // === DATABASE MANAGER API ===
        var dbGroup = app.MapGroup("/api/databases").WithTags("Database Manager");

        dbGroup.MapGet("/", (IDatabaseManagerService dbMgr) => Results.Ok(new
        {
            activeDatabase = dbMgr.ActiveDatabase,
            databases = dbMgr.ListDatabases()
        }));

        dbGroup.MapPost("/", async (CreateDatabaseRequest req, IDatabaseManagerService dbMgr, CancellationToken ct) =>
        {
            var created = await dbMgr.CreateDatabaseAsync(req, ct);
            return Results.Created($"/api/databases/{created.Name}", created);
        });

        dbGroup.MapPost("/{name}/select", (string name, HttpContext ctx, IDatabaseManagerService dbMgr) =>
        {
            if (!dbMgr.IsValidDbName(name) || !dbMgr.ListDatabases().Any(d => string.Equals(d.Name, name, StringComparison.OrdinalIgnoreCase)))
                return Results.NotFound(new { error = $"Database '{name}' tidak ditemukan." });

            ctx.Response.Cookies.Append("saka_db", name, new CookieOptions
            {
                HttpOnly = false,
                SameSite = SameSiteMode.Lax,
                Path = "/",
                Expires = DateTimeOffset.UtcNow.AddDays(30)
            });
            return Results.Ok(new { activeDatabase = name, message = $"Database aktif dialihkan ke '{name}'. Silakan login ulang." });
        });

        dbGroup.MapPost("/{name}/duplicate", (string name, DatabaseActionRequest req, IDatabaseManagerService dbMgr) =>
        {
            dbMgr.DuplicateDatabase(name, req.TargetName, req.MasterPassword);
            return Results.Ok(new { message = $"Database '{name}' berhasil diduplikasi ke '{req.TargetName}'." });
        });

        dbGroup.MapDelete("/{name}", (string name, string masterPassword, IDatabaseManagerService dbMgr) =>
        {
            dbMgr.DeleteDatabase(name, masterPassword);
            return Results.Ok(new { message = $"Database '{name}' berhasil dihapus." });
        });

        dbGroup.MapGet("/{name}/backup", (string name, string masterPassword, IDatabaseManagerService dbMgr) =>
        {
            if (!dbMgr.ValidateMasterPassword(masterPassword))
                return Results.Json(new { error = "Master Password salah." }, statusCode: StatusCodes.Status403Forbidden);

            var bytes = dbMgr.ReadDatabaseBackup(name);
            return Results.File(bytes, "application/octet-stream", $"{name}-backup.db");
        });

        // === BRANDING (public: used by the login page, tab title and favicon) ===
        app.MapGet("/api/branding", async (IServiceProvider sp, CancellationToken ct) =>
        {
            if (usesDbManager && !dbManager.HasAnyDatabase)
                return Results.Ok(new { title = "SAKA ERP", loginBackground = (string?)null, logo = (string?)null, companyName = (string?)null });
            using var scope = sp.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<SakaDbContext>();
            var cfgs = await db.ConfigParameters.AsNoTracking().Where(c => c.Key == "web.title" || c.Key == "web.login_background").ToDictionaryAsync(c => c.Key, c => c.Value, ct);
            var company = await db.Companies.AsNoTracking().OrderBy(c => c.Id == DatabaseSeeder.DefaultCompanyId ? 0 : 1).ThenBy(c => c.Code)
                .Select(c => new { c.Name, c.Logo }).FirstOrDefaultAsync(ct);
            return Results.Ok(new
            {
                title = cfgs.GetValueOrDefault("web.title") is { Length: > 0 } t ? t : "SAKA ERP",
                loginBackground = cfgs.GetValueOrDefault("web.login_background") is { Length: > 0 } bg ? bg : null,
                logo = company?.Logo,
                companyName = company?.Name
            });
        });

        // App settings per company (Sales, Purchase, Inventory, Invoicing)
        app.MapGet("/api/settings/apps", async (ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            var values = await CompanySettings.GetAllAsync(db, tenant.CompanyId, ct);
            return Results.Ok(new
            {
                values,
                canEdit = tenant.HasPermission("apps.manage"),
                settings = CompanySettings.All.Select(d => new
                {
                    d.Key, d.App, d.Section, d.Label, d.Help, d.Type, d.Default, d.Min, d.Max,
                    options = d.Options?.Select(o => new { value = o.Value, label = o.Label })
                })
            });
        }).RequireAuthorization();

        app.MapPut("/api/settings/apps", async (Dictionary<string, string?> values, ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            if (!tenant.HasPermission("apps.manage")) return Results.Forbid();
            var error = await CompanySettings.SaveAsync(db, tenant.CompanyId, values, ct);
            return error is null ? Results.Ok(await CompanySettings.GetAllAsync(db, tenant.CompanyId, ct)) : Results.BadRequest(new { error });
        }).RequireAuthorization();

        app.MapPut("/api/branding", async (BrandingRequest req, ITenantContext tenant, SakaDbContext db, CancellationToken ct) =>
        {
            var isAdmin = tenant.Role is "SUPERADMIN" or "ADMIN";
            if (!isAdmin) return Results.Forbid();
            var title = req.Title?.Trim() ?? "";
            if (title.Length > 60) return Results.BadRequest(new { error = "Judul maksimal 60 karakter." });
            if (req.LoginBackground is { Length: > 0 } bg)
            {
                if (bg.Length > 2_800_000) return Results.BadRequest(new { error = "Gambar background terlalu besar (maks ±2 MB)." });
                if (!System.Text.RegularExpressions.Regex.IsMatch(bg, @"^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$"))
                    return Results.BadRequest(new { error = "Background harus gambar PNG, JPEG, atau WebP." });
            }
            async Task Set(string key, string? value)
            {
                var row = await db.ConfigParameters.FirstOrDefaultAsync(c => c.Key == key, ct);
                if (row is null) db.ConfigParameters.Add(new ConfigParameter { Key = key, Value = value ?? "" });
                else row.Value = value ?? "";
            }
            await Set("web.title", title);
            if (req.LoginBackground is not null) await Set("web.login_background", req.LoginBackground); // "" removes it
            db.AuditLogs.Add(new AuditLog { CompanyId = tenant.CompanyId, UserId = tenant.UserId, Action = "BRANDING_UPDATED", EntityName = "ir.config_parameter", EntityId = "web.title", Detail = title });
            await db.SaveChangesAsync(ct);
            return Results.Ok(new { title });
        }).RequireAuthorization();

        app.MapGet("/api/system/edition", (ILicenseService lic, PluginRegistry reg, IDatabaseManagerService dbMgr) => Results.Ok(new
        {
            version = "SAKABETA0.1",
            activeDatabase = dbMgr.ActiveDatabase,
            edition = lic.CurrentEdition.ToString().ToUpperInvariant(),
            primePluginLoaded = reg.PrimePluginLoaded,
            license = lic.ActiveLicense,
            loadedModules = reg.Modules.Select(m => new
            {
                m.Id,
                m.Name,
                m.Category,
                edition = m.RequiredEdition.ToString().ToUpperInvariant()
            })
        })).RequireAuthorization();

        app.MapGet("/api/apps", async (ITenantContext tenant, IConfiguration cfg, ILicenseService lic, PluginRegistry reg, SakaDbContext db, CancellationToken ct) =>
        {
            var installedIds = await db.InstalledModules
                .Where(m => m.CompanyId == tenant.CompanyId && m.IsInstalled)
                .Select(m => m.ModuleId)
                .ToListAsync(ct);

            var installedSet = installedIds.ToHashSet(StringComparer.OrdinalIgnoreCase);

            var addonsDirCfg = cfg["Plugins:AddonsDirectory"] ?? "../../../addons";
            var primaryDir = Path.IsPathRooted(addonsDirCfg)
                ? addonsDirCfg
                : Path.GetFullPath(Path.Combine(app.Environment.ContentRootPath, addonsDirCfg));
            var extraDir = cfg["Plugins:ExtraAddonsDirectory"];
            var dirs = string.IsNullOrWhiteSpace(extraDir) ? new[] { primaryDir } : new[] { primaryDir, extraDir };
            var addonManifests = PluginRegistry.DiscoverAddonManifests(dirs);

            return Results.Ok(ErpModuleCatalog.GetCatalog(lic, reg.PrimePluginLoaded, installedSet, addonManifests));
        }).RequireAuthorization();

        // ir.ui.menu tree for the current user (installed modules, edition, permissions). load_menus
        app.MapGet("/api/menus", async (HttpContext http, ITenantContext tenant, IConfiguration cfg, ILicenseService lic, PluginRegistry reg, SakaDbContext db, CancellationToken ct) =>
        {
            var addonsDirCfg = cfg["Plugins:AddonsDirectory"] ?? "../../../addons";
            var primaryDir = Path.IsPathRooted(addonsDirCfg)
                ? addonsDirCfg
                : Path.GetFullPath(Path.Combine(app.Environment.ContentRootPath, addonsDirCfg));
            var extraDir = cfg["Plugins:ExtraAddonsDirectory"];
            var dirs = string.IsNullOrWhiteSpace(extraDir) ? new[] { primaryDir } : new[] { primaryDir, extraDir };
            var manifests = PluginRegistry.DiscoverAddonManifests(dirs);

            // sync declared menus (noupdate): core catalogue + addon manifests
            var defs = MenuCatalog.Defaults.Concat(manifests.SelectMany(a => a.Menus.Select(mm => new MenuDef(
                mm.XmlId, mm.Parent, mm.Name, mm.Sequence, mm.Action, a.Id,
                string.Equals(a.RequiredEdition, "PRIME", StringComparison.OrdinalIgnoreCase) ? "PRIME" : "CORE",
                mm.Permission, mm.DebugOnly))));
            await MenuCatalog.SyncAsync(db, defs, ct);
            await SequenceService.EnsureDefaultsAsync(db, tenant.CompanyId, ct);
            await Saka.Modules.Base.CronService.EnsureDefaultsAsync(db, tenant.CompanyId, ct);
            await Saka.Modules.Base.MailTemplateRenderer.EnsureDefaultsAsync(db, tenant.CompanyId, ct);
            await Saka.Modules.Base.ProductCategoryHooks.EnsureDefaultsAsync(db, tenant.CompanyId, ct);
            await ConfigModels.EnsureDefaultsAsync(db, tenant.CompanyId, ct);
            await ProductMasterDefaults.BackfillAsync(db, tenant.CompanyId, ct);
            await AccountingPrimeModels.EnsureDefaultsAsync(db, tenant.CompanyId, ct);
            await ManufacturingModels.EnsureDefaultsAsync(db, tenant.CompanyId, ct);
            await QualityPlmModels.EnsureDefaultsAsync(db, tenant.CompanyId, ct);
            await InvoiceLineService.BackfillAsync(db, tenant.CompanyId, ct);
            await TransferBackfill.RunAsync(db, tenant.CompanyId, ct);
            await InvoiceBackfill.RunAsync(db, tenant.CompanyId, ct);
            await db.BackfillRecIdsAsync(ct);
            if (!await db.ConfigParameters.AnyAsync(ct))
            {
                db.ConfigParameters.AddRange(
                    new ConfigParameter { Key = "web.base.url", Value = $"{http.Request.Scheme}://{http.Request.Host}" },
                    new ConfigParameter { Key = "saka.version", Value = "SAKABETA0.1" },
                    new ConfigParameter { Key = "database.uuid", Value = Guid.NewGuid().ToString() });
                await db.SaveChangesAsync(ct);
            }

            var installedIds = (await db.InstalledModules
                .Where(m => m.CompanyId == tenant.CompanyId && m.IsInstalled)
                .Select(m => m.ModuleId)
                .ToListAsync(ct)).ToHashSet(StringComparer.OrdinalIgnoreCase);
            var visibleModules = ErpModuleCatalog.GetCatalog(lic, reg.PrimePluginLoaded, installedIds, manifests)
                .Where(a => a.IsInstalled).Select(a => a.Id).ToHashSet(StringComparer.OrdinalIgnoreCase);
            visibleModules.UnionWith(["base", "settings", "addons"]);

            var menus = await db.UiMenus.AsNoTracking().Where(m => m.Active).ToListAsync(ct);
            var byId = menus.ToDictionary(m => m.Id);
            var memo = new Dictionary<Guid, bool>();
            bool Visible(UiMenu m)
            {
                if (memo.TryGetValue(m.Id, out var v)) return v;
                v = visibleModules.Contains(m.ModuleId)
                    && (string.IsNullOrWhiteSpace(m.Permission) || tenant.HasPermission(m.Permission))
                    && (m.ParentId is null || (byId.TryGetValue(m.ParentId.Value, out var p) && Visible(p)));
                memo[m.Id] = v;
                return v;
            }
            return Results.Ok(menus.Where(Visible).OrderBy(m => m.Sequence).ThenBy(m => m.Name).Select(m => new
            {
                id = m.Id,
                xmlId = m.XmlId,
                name = m.Name,
                parentId = m.ParentId,
                sequence = m.Sequence,
                action = m.Action,
                module = m.ModuleId,
                edition = m.Edition,
                debugOnly = m.DebugOnly,
                icon = m.Icon
            }));
        }).RequireAuthorization();

        app.MapPost("/api/apps/{moduleId}/install", async (
            string moduleId,
            ITenantContext tenant,
            IConfiguration cfg,
            ILicenseService lic,
            PluginRegistry reg,
            SakaDbContext db,
            CancellationToken ct) =>
        {
            var addonsDirCfg = cfg["Plugins:AddonsDirectory"] ?? "../../../addons";
            var primaryDir = Path.IsPathRooted(addonsDirCfg)
                ? addonsDirCfg
                : Path.GetFullPath(Path.Combine(app.Environment.ContentRootPath, addonsDirCfg));
            var extraDir = cfg["Plugins:ExtraAddonsDirectory"];
            var dirs = string.IsNullOrWhiteSpace(extraDir) ? new[] { primaryDir } : new[] { primaryDir, extraDir };
            var addonManifests = PluginRegistry.DiscoverAddonManifests(dirs);

            var existingSet = (await db.InstalledModules
                .Where(m => m.CompanyId == tenant.CompanyId && m.IsInstalled)
                .Select(m => m.ModuleId)
                .ToListAsync(ct)).ToHashSet(StringComparer.OrdinalIgnoreCase);

            var catalog = ErpModuleCatalog.GetCatalog(lic, reg.PrimePluginLoaded, existingSet, addonManifests);
            var target = catalog.FirstOrDefault(a => string.Equals(a.Id, moduleId, StringComparison.OrdinalIgnoreCase));
            if (target is null)
                return Results.NotFound(new { error = $"Modul '{moduleId}' tidak ditemukan di katalog SAKA Apps." });

            if (target.Edition == "PRIME" && (!reg.PrimePluginLoaded || !lic.IsFeatureEnabled(target.FeatureCode)))
            {
                return Results.Json(new
                {
                    error = "PRIME_LICENSE_REQUIRED",
                    featureCode = target.FeatureCode,
                    message = $"Modul '{target.Name}' termasuk SAKA Prime (Enterprise). Aktifkan plugin Prime & lisensi saka-prime.lic untuk menginstal."
                }, statusCode: StatusCodes.Status403Forbidden);
            }

            var toInstall = new List<string>();
            foreach (var dep in target.Dependencies)
            {
                if (!existingSet.Contains(dep))
                    toInstall.Add(dep);
            }
            toInstall.Add(target.Id);

            foreach (var id in toInstall.Distinct(StringComparer.OrdinalIgnoreCase))
            {
                var rec = await db.InstalledModules.FirstOrDefaultAsync(m => m.CompanyId == tenant.CompanyId && m.ModuleId == id, ct);
                if (rec is null)
                {
                    db.InstalledModules.Add(new InstalledModule
                    {
                        CompanyId = tenant.CompanyId,
                        ModuleId = id,
                        IsInstalled = true,
                        Version = target.Version,
                        InstalledBy = tenant.UserId
                    });
                }
                else
                {
                    rec.IsInstalled = true;
                    rec.InstalledAt = DateTimeOffset.UtcNow;
                    rec.InstalledBy = tenant.UserId;
                }
            }

            db.AuditLogs.Add(new AuditLog
            {
                CompanyId = tenant.CompanyId,
                UserId = tenant.UserId,
                Action = "MODULE_INSTALLED",
                EntityName = "InstalledModule",
                EntityId = target.Id,
                Detail = $"Installed {target.Name} ({string.Join(", ", toInstall)})"
            });

            await db.SaveChangesAsync(ct);
            return Results.Ok(new { message = $"Modul '{target.Name}' berhasil diinstal.", installedModules = toInstall });
        }).RequireAuthorization().WithMetadata(new RequiresPermissionAttribute("apps.manage"));

        app.MapPost("/api/apps/{moduleId}/uninstall", async (
            string moduleId,
            ITenantContext tenant,
            SakaDbContext db,
            CancellationToken ct) =>
        {
            if (moduleId is "addons" or "settings")
                return Results.BadRequest(new { error = $"Modul sistem '{moduleId}' tidak dapat di-uninstall." });

            var rec = await db.InstalledModules.FirstOrDefaultAsync(m => m.CompanyId == tenant.CompanyId && m.ModuleId == moduleId, ct);
            if (rec is null || !rec.IsInstalled)
                return Results.BadRequest(new { error = $"Modul '{moduleId}' sedang tidak terinstal." });

            rec.IsInstalled = false;
            db.AuditLogs.Add(new AuditLog
            {
                CompanyId = tenant.CompanyId,
                UserId = tenant.UserId,
                Action = "MODULE_UNINSTALLED",
                EntityName = "InstalledModule",
                EntityId = moduleId,
                Detail = $"Uninstalled module {moduleId}"
            });

            await db.SaveChangesAsync(ct);
            return Results.Ok(new { message = $"Modul '{moduleId}' berhasil di-uninstall." });
        }).RequireAuthorization().WithMetadata(new RequiresPermissionAttribute("apps.manage"));

        app.MapGet("/api/system/debug-info", async (string? level, ITenantContext tenant, ILicenseService lic, PluginRegistry reg, SakaDbContext db, IDatabaseManagerService dbMgr, IConfiguration cfg, CancellationToken ct) =>
        {
            if (!tenant.HasPermission("debug.read"))
                return Results.Forbid();

            var debugLevel = string.IsNullOrWhiteSpace(level) ? "1" : level.Trim().ToLowerInvariant();
            var dbProviderName = $"{cfg["Database:Provider"] ?? "Sqlite"} ({dbMgr.ActiveDatabase})";

            var models = new[]
            {
                new { model = "identity.companies", clrType = nameof(Company), rows = await db.Companies.CountAsync(ct) },
                new { model = "identity.users", clrType = nameof(User), rows = await db.Users.CountAsync(ct) },
                new { model = "identity.access_groups", clrType = nameof(AccessGroup), rows = await db.AccessGroups.CountAsync(g => g.CompanyId == tenant.CompanyId, ct) },
                new { model = "identity.installed_modules", clrType = nameof(InstalledModule), rows = await db.InstalledModules.CountAsync(m => m.CompanyId == tenant.CompanyId && m.IsInstalled, ct) },
                new { model = "inventory.items", clrType = nameof(Item), rows = await db.Items.CountAsync(i => i.CompanyId == tenant.CompanyId, ct) },
                new { model = "inventory.stock_balances", clrType = nameof(StockBalance), rows = await db.StockBalances.CountAsync(s => s.CompanyId == tenant.CompanyId, ct) },
                new { model = "commercial.sales_orders", clrType = nameof(SalesOrder), rows = await db.SalesOrders.CountAsync(s => s.CompanyId == tenant.CompanyId, ct) },
                new { model = "commercial.purchase_orders", clrType = nameof(PurchaseOrder), rows = await db.PurchaseOrders.CountAsync(p => p.CompanyId == tenant.CompanyId, ct) },
                new { model = "commercial.invoices", clrType = nameof(Invoice), rows = await db.Invoices.CountAsync(i => i.CompanyId == tenant.CompanyId, ct) },
                new { model = "accounting.journal_entries", clrType = nameof(Saka.Modules.Accounting.Domain.JournalEntry), rows = await db.JournalEntries.CountAsync(j => j.CompanyId == tenant.CompanyId, ct) }
            };

            var assemblies = reg.Modules.Select(m => new
            {
                m.Id,
                m.Name,
                edition = m.RequiredEdition.ToString().ToUpperInvariant(),
                assembly = m.GetType().Assembly.GetName().Name,
                version = m.GetType().Assembly.GetName().Version?.ToString() ?? "1.0.0"
            }).ToList();

            var wwwrootAssets = new List<string>();
            var assetsDir = Path.Combine(app.Environment.WebRootPath ?? "", "assets");
            if (Directory.Exists(assetsDir))
                wwwrootAssets.AddRange(Directory.GetFiles(assetsDir).Select(Path.GetFileName)!);

            return Results.Ok(new
            {
                debugLevel,
                environment = app.Environment.EnvironmentName,
                edition = lic.CurrentEdition.ToString().ToUpperInvariant(),
                dbProvider = dbProviderName,
                activeCompanyId = tenant.CompanyId,
                activeUserRole = tenant.Role,
                primePluginLoaded = reg.PrimePluginLoaded,
                models,
                assemblies,
                webAssets = wwwrootAssets
            });
        }).RequireAuthorization();

        app.MapGet("/api/dashboard/summary", async (ITenantContext tenant, SakaDbContext db, ILicenseService lic, CancellationToken ct) =>
        {
            var salesTotals = await db.SalesOrders.Where(o => o.CompanyId == tenant.CompanyId).Select(o => o.GrandTotal).ToListAsync(ct);
            var purchaseTotals = await db.PurchaseOrders.Where(o => o.CompanyId == tenant.CompanyId).Select(o => o.GrandTotal).ToListAsync(ct);
            var stockPairs = await db.StockBalances.Where(s => s.CompanyId == tenant.CompanyId).Select(s => new { s.QtyOnHand, s.AverageCost }).ToListAsync(ct);

            return Results.Ok(new
            {
                edition = lic.CurrentEdition.ToString().ToUpperInvariant(),
                salesTotal = salesTotals.Sum(),
                purchaseTotal = purchaseTotals.Sum(),
                stockValue = stockPairs.Sum(s => s.QtyOnHand * s.AverageCost),
                salesCount = salesTotals.Count,
                purchaseCount = purchaseTotals.Count,
                postedJournals = await db.JournalEntries.CountAsync(j => j.CompanyId == tenant.CompanyId, ct),
                itemCount = await db.Items.CountAsync(i => i.CompanyId == tenant.CompanyId, ct)
            });
        }).RequireAuthorization();

        app.MapGet("/api/addons", (IConfiguration cfg, ILicenseService lic) =>
        {
            var addonsDirCfg = cfg["Plugins:AddonsDirectory"] ?? "../../../addons";
            var primaryDir = Path.IsPathRooted(addonsDirCfg)
                ? addonsDirCfg
                : Path.GetFullPath(Path.Combine(app.Environment.ContentRootPath, addonsDirCfg));
            var extraDir = cfg["Plugins:ExtraAddonsDirectory"];
            var dirs = string.IsNullOrWhiteSpace(extraDir) ? new[] { primaryDir } : new[] { primaryDir, extraDir };

            var manifests = PluginRegistry.DiscoverAddonManifests(dirs);
            return Results.Ok(manifests.Select(m => new
            {
                m.Id,
                m.Name,
                m.Version,
                m.MinCoreVersion,
                m.RequiredEdition,
                m.Category,
                m.License,
                m.Author,
                m.Description,
                m.SchemaName,
                m.Dependencies,
                m.Permissions,
                m.UiSlots,
                isEligible = !string.Equals(m.RequiredEdition, "PRIME", StringComparison.OrdinalIgnoreCase)
                             || lic.CurrentEdition == SakaEdition.Prime
            }));
        }).RequireAuthorization();

        app.MapPost("/api/license/activate", (LicenseActivateRequest req, ILicenseService lic) =>
        {
            var (ok, message) = lic.ActivateLicense(req.LicenseContent);
            return ok
                ? Results.Ok(new { success = true, message, edition = lic.CurrentEdition.ToString().ToUpperInvariant(), license = lic.ActiveLicense })
                : Results.BadRequest(new { success = false, error = message });
        }).RequireAuthorization().WithMetadata(new RequiresPermissionAttribute("license.manage"));

        // 8. Map all registered module endpoints
        foreach (var module in pluginRegistry.Modules)
        {
            module.MapEndpoints(app);
        }

        // Fallback Prime guard when SAKA Prime plugin isn't installed
        if (!pluginRegistry.PrimePluginLoaded)
        {
            app.Map("/api/prime/{**slug}", () => Results.Forbid())
               .RequireAuthorization()
               .WithMetadata(new RequiresPrimeEditionAttribute("SAKA_PRIME"));
        }

        // 9. Serve Web-Based UI static build (explicit routes + SPA fallback)
        Task ServeSpaIndexAsync(HttpContext context)
        {
            var indexPath = Path.Combine(app.Environment.WebRootPath ?? "", "index.html");
            if (File.Exists(indexPath))
            {
                context.Response.ContentType = "text/html; charset=utf-8";
                return context.Response.SendFileAsync(indexPath);
            }

            context.Response.ContentType = "application/json";
            return context.Response.WriteAsJsonAsync(new
            {
                service = "SAKA ERP Core API",
                version = "SAKABETA0.1",
                message = "Web UI dev server runs on Vite (:5173) or build frontend into wwwroot/."
            });
        }

        // Explicit SPA routes for dotted paths like /documentation/SAKABETA0.1 (bypass MapFallback non-file heuristic)
        app.MapGet("/documentation", ServeSpaIndexAsync);
        app.MapGet("/documentation/{**slug}", ServeSpaIndexAsync);
        app.MapGet("/web/database/manager", ServeSpaIndexAsync);
        app.MapGet("/saka", ServeSpaIndexAsync);
        app.MapGet("/saka/{**slug}", ServeSpaIndexAsync);
        // PDF report URLs (/report/pdf/sale.report_saleorder/12) are rendered by the app
        app.MapGet("/report/{**slug}", ServeSpaIndexAsync);

        app.MapFallback(context =>
        {
            if (context.Request.Path.StartsWithSegments("/api"))
            {
                context.Response.StatusCode = StatusCodes.Status404NotFound;
                return Task.CompletedTask;
            }
            return ServeSpaIndexAsync(context);
        });

        await app.RunAsync();
    }
}

public sealed record BrandingRequest(string? Title, string? LoginBackground);
