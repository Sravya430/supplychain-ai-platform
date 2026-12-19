package com.supplychain.backend;

import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.client.registration.ClientRegistration;
import org.springframework.security.oauth2.client.registration.ClientRegistrationRepository;
import org.springframework.security.oauth2.client.registration.ClientRegistrations;
import org.springframework.security.oauth2.client.registration.InMemoryClientRegistrationRepository;
import org.springframework.security.oauth2.client.web.DefaultOAuth2AuthorizationRequestResolver;
import org.springframework.security.oauth2.client.web.OAuth2AuthorizationRequestCustomizers;
import org.springframework.security.oauth2.client.oidc.web.logout.OidcClientInitiatedLogoutSuccessHandler;
import org.springframework.security.oauth2.core.AuthorizationGrantType;
import org.springframework.security.oauth2.core.ClientAuthenticationMethod;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.security.web.AuthenticationEntryPoint;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.access.AccessDeniedHandler;
import org.springframework.security.web.authentication.AuthenticationFailureHandler;
import org.springframework.security.web.authentication.AuthenticationSuccessHandler;
import org.springframework.security.web.authentication.HttpStatusEntryPoint;
import org.springframework.security.web.authentication.session.ChangeSessionIdAuthenticationStrategy;
import org.springframework.security.web.access.intercept.AuthorizationFilter;
import org.springframework.security.web.csrf.CookieCsrfTokenRepository;
import org.springframework.security.web.csrf.CsrfTokenRequestAttributeHandler;
import org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter;
import org.springframework.security.web.util.matcher.RequestMatcher;
import org.springframework.security.oauth2.client.oidc.userinfo.OidcUserService;
import org.springframework.security.oauth2.client.userinfo.OAuth2UserRequest;
import org.springframework.security.oauth2.client.userinfo.OAuth2UserService;
import org.springframework.security.oauth2.core.user.OAuth2User;
import org.springframework.security.oauth2.client.authentication.OAuth2AuthenticationToken;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.savedrequest.NullRequestCache;
import org.springframework.security.web.authentication.logout.LogoutSuccessHandler;
import org.springframework.security.web.csrf.CsrfTokenRepository;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.stereotype.Component;
import org.springframework.dao.DataAccessException;
import org.springframework.security.oauth2.core.OAuth2AuthenticationException;
import org.springframework.security.oauth2.core.OAuth2Error;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.context.SecurityContextRepository;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.Arrays;
import java.util.List;
import java.util.Set;
import java.util.function.Consumer;

@Configuration
@EnableWebSecurity
public class SecurityConfiguration {

    @Bean
    SecurityFilterChain applicationSecurity(HttpSecurity http,
            ObjectProvider<ClientRegistrationRepository> clientRegistrations,
            ObjectProvider<MappedOidcUserService> oidcUserService,
            AppUserService appUsers,
            CorsConfigurationSource corsSource,
            @Value("${app.auth.enabled:false}") boolean oidcEnabled,
            @Value("${app.auth.cookie.secure:false}") boolean secureCookie,
            @Value("${app.frontend.base-url:http://localhost:5173}") String frontendBaseUrl) throws Exception {

        CookieCsrfTokenRepository csrfRepository = CookieCsrfTokenRepository.withHttpOnlyFalse();
        csrfRepository.setCookieCustomizer(cookie -> cookie.path("/")
            .sameSite("Lax").secure(secureCookie));

        http
            .cors(cors -> cors.configurationSource(corsSource))
            .headers(headers -> headers
                .contentSecurityPolicy(csp -> csp.policyDirectives("default-src 'none'; frame-ancestors 'none'"))
                .referrerPolicy(referrer -> referrer.policy(ReferrerPolicyHeaderWriter.ReferrerPolicy.NO_REFERRER))
                .permissionsPolicyHeader(permissions -> permissions.policy("camera=(), microphone=(), geolocation=()")))
            .csrf(csrf -> csrf.csrfTokenRepository(csrfRepository)
                .csrfTokenRequestHandler(new CsrfTokenRequestAttributeHandler()))
            .sessionManagement(session -> session
                .sessionCreationPolicy(SessionCreationPolicy.IF_REQUIRED)
                .sessionFixation(fixation -> fixation.changeSessionId()))
            .requestCache(cache -> cache.requestCache(new NullRequestCache()))
            .authorizeHttpRequests(authorize -> authorize
                .requestMatchers(HttpMethod.GET, "/api/health", "/api/auth/config", "/api/auth/csrf").permitAll()
                .requestMatchers("/oauth2/**", "/login/oauth2/**").permitAll()
                .requestMatchers("/api/admin/**").hasRole("ADMIN")
                .requestMatchers(HttpMethod.POST, "/api/inventory/*/adjustments")
                    .hasAnyRole("ADMIN", "INVENTORY_MANAGER")
                .requestMatchers(HttpMethod.POST, "/api/inventory/*/assessment/review")
                    .hasAnyRole("ADMIN", "OPERATIONS_MANAGER")
                .requestMatchers(HttpMethod.POST, "/api/inventory/purchase-orders/**")
                    .hasAnyRole("ADMIN", "OPERATIONS_MANAGER")
                .requestMatchers(HttpMethod.POST, "/api/inventory/*/allocations")
                    .hasAnyRole("ADMIN", "OPERATIONS_MANAGER")
                .requestMatchers(HttpMethod.DELETE, "/api/inventory/*/allocations/**")
                    .hasAnyRole("ADMIN", "OPERATIONS_MANAGER")
                .requestMatchers(HttpMethod.DELETE, "/api/inventory/purchase-orders/*/receipts/*")
                    .hasAnyRole("ADMIN", "OPERATIONS_MANAGER")
                .requestMatchers(HttpMethod.PUT, "/api/inventory/*/policy")
                    .hasAnyRole("ADMIN", "INVENTORY_MANAGER")
                .requestMatchers(HttpMethod.GET,
                    "/api/auth/session", "/api/health/database", "/api/status",
                    "/api/inventory", "/api/inventory/**", "/api/suppliers/**",
                    "/api/shipments/**", "/api/forecast/**", "/api/ai/**")
                    .hasAnyRole("ADMIN", "INVENTORY_MANAGER", "OPERATIONS_MANAGER", "VIEWER")
                .requestMatchers(HttpMethod.POST, "/api/inventory").hasAnyRole("ADMIN", "INVENTORY_MANAGER")
                .requestMatchers(HttpMethod.PUT, "/api/inventory/*").hasAnyRole("ADMIN", "INVENTORY_MANAGER")
                .requestMatchers(HttpMethod.DELETE, "/api/inventory/*").hasAnyRole("ADMIN", "INVENTORY_MANAGER")
                .requestMatchers(HttpMethod.POST, "/api/suppliers/**", "/api/shipments/**")
                    .hasAnyRole("ADMIN", "OPERATIONS_MANAGER")
                .requestMatchers(HttpMethod.PUT, "/api/suppliers/**", "/api/shipments/**")
                    .hasAnyRole("ADMIN", "OPERATIONS_MANAGER")
                .requestMatchers(HttpMethod.DELETE, "/api/suppliers/**", "/api/shipments/**")
                    .hasAnyRole("ADMIN", "OPERATIONS_MANAGER")
                .requestMatchers("/api/**").denyAll()
                .anyRequest().denyAll())
            .exceptionHandling(errors -> errors
                .authenticationEntryPoint(jsonAuthenticationEntryPoint())
                .accessDeniedHandler(jsonAccessDeniedHandler()))
            .logout(logout -> logout
                .logoutRequestMatcher(request -> "POST".equals(request.getMethod())
                    && "/api/auth/logout".equals(request.getServletPath()))
                .invalidateHttpSession(true)
                .clearAuthentication(true)
                .deleteCookies("JSESSIONID", "XSRF-TOKEN")
                .logoutSuccessHandler(oidcLogoutHandler(clientRegistrations, frontendBaseUrl)))
            .addFilterBefore(new RefreshAppAuthoritiesFilter(appUsers), AuthorizationFilter.class);

        if (oidcEnabled) {
            ClientRegistrationRepository registrations = clientRegistrations.getIfAvailable();
            MappedOidcUserService userService = oidcUserService.getIfAvailable();
            if (registrations == null || userService == null) {
                throw new IllegalStateException("OIDC is enabled but its provider configuration is incomplete");
            }
            DefaultOAuth2AuthorizationRequestResolver resolver =
                new DefaultOAuth2AuthorizationRequestResolver(registrations, "/oauth2/authorization");
            resolver.setAuthorizationRequestCustomizer(OAuth2AuthorizationRequestCustomizers.withPkce());
            http.oauth2Login(login -> login
                .authorizationEndpoint(endpoint -> endpoint.authorizationRequestResolver(resolver))
                .userInfoEndpoint(userInfo -> userInfo.oidcUserService(userService))
                .successHandler((request, response, authentication) -> response.sendRedirect(frontendBaseUrl + "/"))
                .failureHandler((request, response, exception) ->
                    response.sendRedirect(frontendBaseUrl + "/?auth=failed")));
        } else {
            http.formLogin(AbstractHttpConfigurer::disable)
                .httpBasic(AbstractHttpConfigurer::disable);
        }
        return http.build();
    }

    @Bean
    CorsConfigurationSource corsConfigurationSource(
            @Value("${app.cors.allowed-origins:http://localhost:5173}") String allowedOrigins) {
        CorsConfiguration cors = new CorsConfiguration();
        cors.setAllowedOrigins(Arrays.stream(allowedOrigins.split(","))
            .map(String::trim).filter(value -> !value.isBlank()).toList());
        cors.setAllowCredentials(true);
        cors.setAllowedMethods(List.of("GET", "POST", "PUT", "DELETE", "OPTIONS"));
        cors.setAllowedHeaders(List.of("Content-Type", "X-XSRF-TOKEN"));
        cors.setMaxAge(600L);
        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/api/**", cors);
        return source;
    }

    @Bean
    SecurityContextRepository securityContextRepository() {
        return new HttpSessionSecurityContextRepository();
    }

    @Bean
    @ConditionalOnProperty(name = "app.auth.enabled", havingValue = "true")
    ClientRegistrationRepository oidcClientRegistrationRepository(
            @Value("${app.auth.oidc.issuer-uri:}") String issuer,
            @Value("${app.auth.oidc.client-id:}") String clientId,
            @Value("${app.auth.oidc.client-secret:}") String clientSecret) {
        if (issuer.isBlank() || clientId.isBlank() || clientSecret.isBlank()) {
            throw new IllegalStateException("OIDC issuer, client ID, and client secret must be configured");
        }
        ClientRegistration registration = ClientRegistrations.fromIssuerLocation(issuer)
            .registrationId("keycloak")
            .clientId(clientId)
            .clientSecret(clientSecret)
            .clientName("Nitisara")
            .clientAuthenticationMethod(ClientAuthenticationMethod.CLIENT_SECRET_BASIC)
            .authorizationGrantType(AuthorizationGrantType.AUTHORIZATION_CODE)
            .redirectUri("{baseUrl}/login/oauth2/code/{registrationId}")
            .scope("openid", "profile", "email")
            .clientSettings(ClientRegistration.ClientSettings.builder().requireProofKey(true).build())
            .build();
        return new InMemoryClientRegistrationRepository(registration);
    }

    @Bean
    MappedOidcUserService mappedOidcUserService(AppUserService users) {
        return new MappedOidcUserService(users);
    }

    @Bean
    AuthenticationEntryPoint jsonAuthenticationEntryPoint() {
        return (request, response, exception) -> {
            response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
            response.setContentType(MediaType.APPLICATION_JSON_VALUE);
            response.getWriter().write("{\"error\":\"authentication_required\"}");
        };
    }

    @Bean
    AccessDeniedHandler jsonAccessDeniedHandler() {
        return (request, response, exception) -> {
            response.setStatus(HttpServletResponse.SC_FORBIDDEN);
            response.setContentType(MediaType.APPLICATION_JSON_VALUE);
            response.getWriter().write("{\"error\":\"access_denied\"}");
        };
    }

    private static LogoutSuccessHandler oidcLogoutHandler(
            ObjectProvider<ClientRegistrationRepository> registrations, String frontendBaseUrl) {
        ClientRegistrationRepository repository = registrations.getIfAvailable();
        if (repository == null) {
            return (request, response, authentication) -> response.setStatus(HttpServletResponse.SC_NO_CONTENT);
        }
        OidcClientInitiatedLogoutSuccessHandler handler = new OidcClientInitiatedLogoutSuccessHandler(repository);
        handler.setPostLogoutRedirectUri(frontendBaseUrl + "/");
        return handler;
    }

    @Bean
    OidcSettingsGuard oidcSettingsGuard(Environment environment,
            @Value("${app.auth.enabled:false}") boolean oidcEnabled,
            @Value("${app.auth.cookie.secure:false}") boolean secureCookie) {
        return new OidcSettingsGuard(environment, oidcEnabled, secureCookie);
    }

    static class OidcSettingsGuard {
        OidcSettingsGuard(Environment environment, boolean oidcEnabled, boolean secureCookie) {
            String[] profiles = environment.getActiveProfiles();
            boolean test = profiles.length == 1 && profiles[0].equalsIgnoreCase("test");
            boolean local = profiles.length == 1 && profiles[0].equalsIgnoreCase("local");
            if (!test && !oidcEnabled) {
                throw new IllegalStateException("OIDC must be enabled outside the test profile");
            }
            if (!test && !local && !secureCookie) {
                throw new IllegalStateException("Secure session/CSRF cookies are required outside local development over HTTPS");
            }
        }
    }

    static final class RefreshAppAuthoritiesFilter extends OncePerRequestFilter {
        private final AppUserService users;
        RefreshAppAuthoritiesFilter(AppUserService users) { this.users = users; }

        @Override
        protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
                throws ServletException, IOException {
            var authentication = SecurityContextHolder.getContext().getAuthentication();
            if (authentication instanceof OAuth2AuthenticationToken oauth
                    && authentication.getPrincipal() instanceof OidcUser oidcUser) {
                try {
                    var mapped = users.findByIdentity(oidcUser.getIssuer().toString(), oidcUser.getSubject());
                    if (mapped.isEmpty() || !mapped.get().enabled()) {
                        SecurityContextHolder.clearContext();
                        var session = request.getSession(false);
                        if (session != null) session.invalidate();
                        response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
                        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
                        response.getWriter().write("{\"error\":\"authentication_required\"}");
                        return;
                    }
                    var authorities = mapped.get().roles().stream()
                        .map(role -> new SimpleGrantedAuthority("ROLE_" + role)).toList();
                    var refreshed = new OAuth2AuthenticationToken(oidcUser, authorities,
                        oauth.getAuthorizedClientRegistrationId());
                    refreshed.setDetails(oauth.getDetails());
                    SecurityContextHolder.getContext().setAuthentication(refreshed);
                } catch (DataAccessException unavailable) {
                    SecurityContextHolder.clearContext();
                    response.setStatus(HttpServletResponse.SC_SERVICE_UNAVAILABLE);
                    response.setContentType(MediaType.APPLICATION_JSON_VALUE);
                    response.getWriter().write("{\"error\":\"authorization_unavailable\"}");
                    return;
                }
            }
            chain.doFilter(request, response);
        }
    }
}
