package com.communityhub.flat;

import com.communityhub.auth.UserEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;

@Entity
@Table(name = "user_flats")
public class UserFlatEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false)
    private UserEntity user;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "flat_id", nullable = false)
    private FlatEntity flat;

    @Enumerated(EnumType.STRING)
    @Column(name = "occupancy_type", nullable = false, length = 20)
    private OccupancyType occupancyType;

    @Column(name = "primary_flat", nullable = false)
    private boolean primaryFlat = true;

    @Column(nullable = false)
    private boolean active = true;

    public Long getId() {
        return id;
    }

    public UserEntity getUser() {
        return user;
    }

    public void setUser(UserEntity user) {
        this.user = user;
    }

    public FlatEntity getFlat() {
        return flat;
    }

    public void setFlat(FlatEntity flat) {
        this.flat = flat;
    }

    public OccupancyType getOccupancyType() {
        return occupancyType;
    }

    public void setOccupancyType(OccupancyType occupancyType) {
        this.occupancyType = occupancyType;
    }

    public boolean isPrimaryFlat() {
        return primaryFlat;
    }

    public void setPrimaryFlat(boolean primaryFlat) {
        this.primaryFlat = primaryFlat;
    }

    public boolean isActive() {
        return active;
    }

    public void setActive(boolean active) {
        this.active = active;
    }
}
