package com.communityhub.auth;

import com.communityhub.community.CommunityEntity;
import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.io.Decoders;
import io.jsonwebtoken.security.Keys;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import javax.crypto.SecretKey;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.Base64;
import java.util.Date;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class JwtServiceTest {

    private static final String VALID_SECRET = randomBase64Key();
    private static final String OTHER_SECRET = randomBase64Key();
    private static final String ISSUER = "communityhub-test";
    private static final String AUDIENCE = "communityhub-api-test";

    private static String randomBase64Key() {
        byte[] bytes = new byte[32];
        new SecureRandom().nextBytes(bytes);
        return Base64.getEncoder().encodeToString(bytes);
    }

    @Test
    void constructorRejectsInvalidConfig() {
        assertThatThrownBy(() -> new JwtService("", 3600, ISSUER, AUDIENCE))
                .isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> new JwtService("not-valid-base64!!!", 3600, ISSUER, AUDIENCE))
                .isInstanceOf(IllegalStateException.class);
        // "c2hvcnQ=" decodes to "short" (5 bytes < 32 bytes)
        assertThatThrownBy(() -> new JwtService("c2hvcnQ=", 3600, ISSUER, AUDIENCE))
                .isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> new JwtService(VALID_SECRET, 0, ISSUER, AUDIENCE))
                .isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> new JwtService(VALID_SECRET, -10, ISSUER, AUDIENCE))
                .isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> new JwtService(VALID_SECRET, 3600, " ", AUDIENCE))
                .isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> new JwtService(VALID_SECRET, 3600, ISSUER, ""))
                .isInstanceOf(IllegalStateException.class);
    }

    @Test
    void issueAndParseRoundTripSucceeds() {
        JwtService service = new JwtService(VALID_SECRET, 3600, ISSUER, AUDIENCE);
        UserEntity user = buildUser(42L, 7L, "res@example.test", Role.RESIDENT);

        String token = service.issueToken(user);
        AuthenticatedUser parsed = service.parseToken(token);

        assertThat(parsed.userId()).isEqualTo(42L);
        assertThat(parsed.communityId()).isEqualTo(7L);
        assertThat(parsed.email()).isEqualTo("res@example.test");
        assertThat(parsed.role()).isEqualTo(Role.RESIDENT);
    }

    @Test
    void parseRejectsExpiredTamperedWrongIssuerWrongAudienceAndMissingClaims() {
        JwtService service = new JwtService(VALID_SECRET, 3600, ISSUER, AUDIENCE);
        SecretKey key = Keys.hmacShaKeyFor(Decoders.BASE64.decode(VALID_SECRET));
        SecretKey otherKey = Keys.hmacShaKeyFor(Decoders.BASE64.decode(OTHER_SECRET));
        Instant now = Instant.now();

        String expired = Jwts.builder()
                .issuer(ISSUER).audience().add(AUDIENCE).and()
                .subject("1").claim("communityId", 1L).claim("email", "a@example.test").claim("role", "RESIDENT")
                .issuedAt(Date.from(now.minusSeconds(120)))
                .expiration(Date.from(now.minusSeconds(60)))
                .signWith(key).compact();
        assertThatThrownBy(() -> service.parseToken(expired)).isInstanceOf(JwtException.class);

        String tampered = Jwts.builder()
                .issuer(ISSUER).audience().add(AUDIENCE).and()
                .subject("1").claim("communityId", 1L).claim("email", "a@example.test").claim("role", "RESIDENT")
                .expiration(Date.from(now.plusSeconds(3600)))
                .signWith(otherKey).compact();
        assertThatThrownBy(() -> service.parseToken(tampered)).isInstanceOf(JwtException.class);

        String wrongIssuer = Jwts.builder()
                .issuer("wrong").audience().add(AUDIENCE).and()
                .subject("1").claim("communityId", 1L).claim("email", "a@example.test").claim("role", "RESIDENT")
                .expiration(Date.from(now.plusSeconds(3600)))
                .signWith(key).compact();
        assertThatThrownBy(() -> service.parseToken(wrongIssuer)).isInstanceOf(JwtException.class);

        String wrongAudience = Jwts.builder()
                .issuer(ISSUER).audience().add("wrong-aud").and()
                .subject("1").claim("communityId", 1L).claim("email", "a@example.test").claim("role", "RESIDENT")
                .expiration(Date.from(now.plusSeconds(3600)))
                .signWith(key).compact();
        assertThatThrownBy(() -> service.parseToken(wrongAudience)).isInstanceOf(JwtException.class);

        String missingRole = Jwts.builder()
                .issuer(ISSUER).audience().add(AUDIENCE).and()
                .subject("1").claim("communityId", 1L).claim("email", "a@example.test")
                .expiration(Date.from(now.plusSeconds(3600)))
                .signWith(key).compact();
        assertThatThrownBy(() -> service.parseToken(missingRole)).isInstanceOf(JwtException.class);

        String missingCommunity = Jwts.builder()
                .issuer(ISSUER).audience().add(AUDIENCE).and()
                .subject("1").claim("email", "a@example.test").claim("role", "RESIDENT")
                .expiration(Date.from(now.plusSeconds(3600)))
                .signWith(key).compact();
        assertThatThrownBy(() -> service.parseToken(missingCommunity)).isInstanceOf(JwtException.class);

        String missingEmail = Jwts.builder()
                .issuer(ISSUER).audience().add(AUDIENCE).and()
                .subject("1").claim("communityId", 1L).claim("role", "RESIDENT")
                .expiration(Date.from(now.plusSeconds(3600)))
                .signWith(key).compact();
        assertThatThrownBy(() -> service.parseToken(missingEmail)).isInstanceOf(JwtException.class);
    }

    private UserEntity buildUser(Long userId, Long communityId, String email, Role role) {
        CommunityEntity community = new CommunityEntity();
        ReflectionTestUtils.setField(community, "id", communityId);
        UserEntity user = new UserEntity();
        ReflectionTestUtils.setField(user, "id", userId);
        user.setCommunity(community);
        user.setEmail(email);
        user.setRole(role);
        return user;
    }
}
