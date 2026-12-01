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
        var builder = WebApplication.CreateBuilder(args);

        // 1. Database Provider (PostgreSQL 16+ for production, SQLite local dev fallback)
        var dbProvider = builder.Configuration["Database:Provider"] ?? "Sqlite";
        var connStr = builder.Configuration.GetConnectionString("DefaultConnection");
        if (string.Equals(dbProvider, "Postgres", StringComparison.OrdinalIgnoreCase) && !string.IsNullOrWhiteSpace(connStr))
        {
            builder.Services.AddDbContext<SakaDbContext>(opts => opts.UseNpgsql(connStr));
        }
        else
        {
            var sqlitePath = builder.Configuration["Database:SqlitePath"] ?? "saka-core-dev.db";
            builder.Services.AddDbContext<SakaDbContext>(opts => opts.UseSqlite($"Data Source={sqlitePath}"));
        }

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
        builder.Services.AddHttpContextAccessor();
        builder.Services.AddScoped<ITenantContext, HttpTenantContext>();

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

        // Rate limiting on auth endpoints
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
                      .AllowAnyMethod());
        });

        // 4. Register Core Modules + Discover External Plugin Assemblies (saka-prime / addons)
        var pluginRegistry = new PluginRegistry();
        pluginRegistry.Modules.AddRange(new ISakaModule[]
        {
            new IdentityModule(),
            new InventoryModule(),
            new AccountingModule(),
            new CommercialModule()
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

        // 5. Seed Initial ERP Data
        using (var scope = app.Services.CreateScope())
        {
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
                // Never expose internal file paths or stack traces (File Path Disclosure guard)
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
        app.UseRateLimiter();
        app.UseAuthentication();
        app.UseAuthorization();
        app.UseMiddleware<SakaSecurityGateMiddleware>();

        // 7. System, Apps Catalog, Add-ons & Licensing Endpoints
        app.MapGet("/api/health", (ILicenseService lic, PluginRegistry reg) => Results.Ok(new
        {
            status = "healthy",
            service = "SAKA ERP Core API",
            edition = lic.CurrentEdition.ToString().ToUpperInvariant(),
            primePluginLoaded = reg.PrimePluginLoaded,
            timestamp = DateTimeOffset.UtcNow
        }));

        app.MapGet("/api/system/edition", (ILicenseService lic, PluginRegistry reg) => Results.Ok(new
        {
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

        app.MapGet("/api/apps", (ILicenseService lic, PluginRegistry reg) =>
        {
            return Results.Ok(ErpModuleCatalog.GetCatalog(lic, reg.PrimePluginLoaded));
        }).RequireAuthorization();

        app.MapGet("/api/dashboard/summary", async (ITenantContext tenant, SakaDbContext db, ILicenseService lic, CancellationToken ct) =>
        {
            var salesTotals = await db.SalesOrders.Where(o => o.CompanyId == tenant.CompanyId).Select(o => o.GrandTotal).ToListAsync(ct);
            var purchaseTotals = await db.PurchaseOrders.Where(o => o.CompanyId == tenant.CompanyId).Select(o => o.GrandTotal).ToListAsync(ct);
            var stockPairs = await db.StockBalances.Where(s => s.CompanyId == tenant.CompanyId).Select(s => new { s.QtyOnHand, s.AverageCost }).ToListAsync(ct);

            var salesTotal = salesTotals.Sum();
            var purchaseTotal = purchaseTotals.Sum();
            var stockValue = stockPairs.Sum(s => s.QtyOnHand * s.AverageCost);
            var salesCount = salesTotals.Count;
            var purchaseCount = purchaseTotals.Count;
            var postedJournals = await db.JournalEntries.CountAsync(j => j.CompanyId == tenant.CompanyId, ct);
            var itemCount = await db.Items.CountAsync(i => i.CompanyId == tenant.CompanyId, ct);

            return Results.Ok(new
            {
                edition = lic.CurrentEdition.ToString().ToUpperInvariant(),
                salesTotal,
                purchaseTotal,
                stockValue,
                salesCount,
                purchaseCount,
                postedJournals,
                itemCount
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

        // 9. Serve Web-Based UI static build (SPA fallback)
        app.MapFallback(context =>
        {
            if (context.Request.Path.StartsWithSegments("/api"))
            {
                context.Response.StatusCode = StatusCodes.Status404NotFound;
                return Task.CompletedTask;
            }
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
                message = "Web UI dev server runs on Vite (:5173) or build frontend into wwwroot/."
            });
        });

        await app.RunAsync();
    }
}
