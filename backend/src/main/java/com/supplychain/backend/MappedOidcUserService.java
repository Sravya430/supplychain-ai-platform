package com.supplychain.backend;

import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.client.oidc.userinfo.OidcUserService;
import org.springframework.security.oauth2.client.userinfo.OAuth2UserService;
import org.springframework.security.oauth2.core.OAuth2AuthenticationException;
import org.springframework.security.oauth2.core.OAuth2Error;
import org.springframework.security.oauth2.core.oidc.user.DefaultOidcUser;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.security.oauth2.client.oidc.userinfo.OidcUserRequest;

import java.util.List;

public class MappedOidcUserService implements OAuth2UserService<OidcUserRequest, OidcUser> {
    private final OidcUserService delegate = new OidcUserService();
    private final AppUserService users;

    public MappedOidcUserService(AppUserService users) {
        this.users = users;
    }

    @Override
    public OidcUser loadUser(OidcUserRequest request) throws OAuth2AuthenticationException {
        OidcUser identity = delegate.loadUser(request);
        var mapped = users.findByIdentity(identity.getIssuer().toString(), identity.getSubject())
            .filter(AppUserService.LocalAppUser::enabled)
            .orElseThrow(() -> new OAuth2AuthenticationException(
                new OAuth2Error("access_denied"), "Application access is not provisioned"));
        List<SimpleGrantedAuthority> authorities = mapped.roles().stream()
            .map(role -> new SimpleGrantedAuthority("ROLE_" + role)).toList();
        return new DefaultOidcUser(authorities, identity.getIdToken());
    }
}
