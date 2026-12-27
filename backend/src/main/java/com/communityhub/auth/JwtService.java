package com.communityhub.auth;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.MalformedJwtException;
import io.jsonwebtoken.io.Decoders;
import io.jsonwebtoken.io.DecodingException;
import io.jsonwebtoken.security.Keys;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import javax.crypto.SecretKey;
import java.time.Instant;
import java.util.Date;

@Service
public class JwtService {

    private final SecretKey secretKey;
    private final long expirationSeconds;
    private final String issuer;
    private final String audience;

    public JwtService(
            @Value("${app.jwt.secret}") String base64Secret,
            @Value("${app.jwt.expiration-seconds:3600}") long expirationSeconds,
            @Value("${app.jwt.issuer:communityhub}") String issuer,
            @Value("${app.jwt.audience:communityhub-api}") String audience
    ) {
        if (base64Secret == null || base64Secret.isBlank()) {
            throw new IllegalStateException("JWT_SECRET must be configured (Base64-encoded 256-bit key).");
        }
        byte[] keyBytes;
        try {
            keyBytes = Decoders.BASE64.decode(base64Secret.trim());
        } catch (DecodingException | IllegalArgumentException ex) {
            throw new IllegalStateException("JWT_SECRET must be valid Base64.", ex);
        }
        if (keyBytes.length < 32) {
            throw new IllegalStateException("JWT_SECRET must decode to at least 32 bytes (256 bits).");
        }
        if (expirationSeconds <= 0) {
            throw new IllegalStateException("JWT_EXPIRATION_SECONDS must be positive.");
        }
        if (issuer == null || issuer.isBlank()) {
            throw new IllegalStateException("app.jwt.issuer must not be blank.");
        }
        if (audience == null || audience.isBlank()) {
            throw new IllegalStateException("app.jwt.audience must not be blank.");
        }
        this.secretKey = Keys.hmacShaKeyFor(keyBytes);
        this.expirationSeconds = expirationSeconds;
        this.issuer = issuer.trim();
        this.audience = audience.trim();
    }

    public String issueToken(UserEntity user) {
        Instant now = Instant.now();
        Instant expiry = now.plusSeconds(expirationSeconds);
        return Jwts.builder()
                .issuer(issuer)
                .audience().add(audience).and()
                .subject(String.valueOf(user.getId()))
                .claim("communityId", user.getCommunity().getId())
                .claim("email", user.getEmail())
                .claim("role", user.getRole().name())
                .issuedAt(Date.from(now))
                .expiration(Date.from(expiry))
                .signWith(secretKey)
                .compact();
    }

    public record ParsedToken(AuthenticatedUser user, Instant expiresAt) {
    }

    public AuthenticatedUser parseToken(String token) throws JwtException {
        return parseTokenWithExpiry(token).user();
    }

    public ParsedToken parseTokenWithExpiry(String token) throws JwtException {
        Claims claims = Jwts.parser()
                .verifyWith(secretKey)
                .requireIssuer(issuer)
                .requireAudience(audience)
                .build()
                .parseSignedClaims(token)
                .getPayload();

        Date expiration = claims.getExpiration();
        if (expiration == null) {
            throw new MalformedJwtException("Missing expiration claim");
        }

        String subject = claims.getSubject();
        if (subject == null || subject.isBlank()) {
            throw new MalformedJwtException("Missing subject claim");
        }
        Long userId;
        try {
            userId = Long.parseLong(subject);
        } catch (NumberFormatException ex) {
            throw new MalformedJwtException("Invalid subject claim", ex);
        }

        Number communityIdClaim = claims.get("communityId", Number.class);
        if (communityIdClaim == null) {
            throw new MalformedJwtException("Missing communityId claim");
        }
        Long communityId = communityIdClaim.longValue();

        String email = claims.get("email", String.class);
        if (email == null || email.isBlank()) {
            throw new MalformedJwtException("Missing email claim");
        }

        String roleClaim = claims.get("role", String.class);
        if (roleClaim == null || roleClaim.isBlank()) {
            throw new MalformedJwtException("Missing role claim");
        }
        Role role;
        try {
            role = Role.valueOf(roleClaim);
        } catch (IllegalArgumentException ex) {
            throw new MalformedJwtException("Invalid role claim", ex);
        }

        return new ParsedToken(
                new AuthenticatedUser(userId, communityId, email, role),
                expiration.toInstant()
        );
    }

    public long getExpirationSeconds() {
        return expirationSeconds;
    }

    public String getIssuer() {
        return issuer;
    }

    public String getAudience() {
        return audience;
    }
}
