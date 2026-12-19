package com.supplychain.backend;

import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertThrows;

class OidcSettingsGuardTest {

    @Test
    void requiresOidcWhenNoProfileIsSelected() {
        assertThrows(IllegalStateException.class,
            () -> new SecurityConfiguration.OidcSettingsGuard(new MockEnvironment(), false, false));
    }

    @Test
    void unknownDeploymentProfileCannotDisableOidc() {
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles("container");

        assertThrows(IllegalStateException.class,
            () -> new SecurityConfiguration.OidcSettingsGuard(environment, false, false));
    }

    @Test
    void deploymentProfileRequiresSecureCookies() {
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles("container");

        assertThrows(IllegalStateException.class,
            () -> new SecurityConfiguration.OidcSettingsGuard(environment, true, false));
    }

    @Test
    void mixingLocalAndDeploymentProfilesDoesNotPermitInsecureCookies() {
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles("local", "production-eu");

        assertThrows(IllegalStateException.class,
            () -> new SecurityConfiguration.OidcSettingsGuard(environment, true, false));
    }

    @Test
    void deploymentProfileAcceptsOidcAndSecureCookies() {
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles("production-eu");

        assertDoesNotThrow(
            () -> new SecurityConfiguration.OidcSettingsGuard(environment, true, true));
    }

    @Test
    void localProfileAllowsHttpCookieButStillRequiresOidc() {
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles("local");

        assertDoesNotThrow(
            () -> new SecurityConfiguration.OidcSettingsGuard(environment, true, false));
        assertThrows(IllegalStateException.class,
            () -> new SecurityConfiguration.OidcSettingsGuard(environment, false, false));
    }

    @Test
    void testProfileAllowsSecurityMocksWithoutOidc() {
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles("test");

        assertDoesNotThrow(
            () -> new SecurityConfiguration.OidcSettingsGuard(environment, false, false));
    }
}
