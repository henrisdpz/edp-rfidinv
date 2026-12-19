from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

Role = Literal["admin", "operator", "viewer"]


class Credentials(BaseModel):
    username: str = Field(min_length=3, max_length=40, pattern=r"^[A-Za-z0-9_.-]+$")
    password: str = Field(min_length=8, max_length=128)


class User(BaseModel):
    username: str
    role: Role
    avatar: str | None = None


class ManagedUser(User):
    id: int
    protected: bool = False


class UserRole(BaseModel):
    role: Role


class NewUser(Credentials, UserRole):
    pass


class PasswordChange(BaseModel):
    current_password: str = Field(min_length=8, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)


class AvatarChange(BaseModel):
    avatar: str | None = Field(max_length=350_000)


class EquipmentInput(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    asset_tag: str = Field(min_length=1, max_length=60)
    name: str = Field(min_length=1, max_length=120)
    location: str = Field(default="", max_length=120)
    category: str = Field(default="", max_length=120)
    manufacturer: str = Field(default="", max_length=120)
    status: Literal["IN_STOCK", "ASSIGNED", "IN_TRANSIT", "IN_MAINTENANCE", "LOANED", "QUARANTINE", "LOST", "DISCARDED"] = "IN_STOCK"
    parent_id: int | None = Field(default=None, gt=0)
    site_id: int | None = Field(default=None, gt=0)
    vehicle_id: int | None = Field(default=None, gt=0)


class Equipment(EquipmentInput):
    id: int


class EquipmentCreate(EquipmentInput):
    organization_id: int | None = Field(default=None, gt=0)
    zone_id: int | None = Field(default=None, gt=0)


CatalogKind = Literal["location", "site", "vehicle"]


class Coordinates(BaseModel):
    latitude: float | None = Field(default=None, ge=-90, le=90, allow_inf_nan=False)
    longitude: float | None = Field(default=None, ge=-180, le=180, allow_inf_nan=False)

    @model_validator(mode="after")
    def validate_pair(self):
        if (self.latitude is None) != (self.longitude is None):
            raise ValueError("Informe latitude e longitude juntas.")
        return self


class CatalogInput(Coordinates):
    model_config = ConfigDict(str_strip_whitespace=True)
    name: str = Field(min_length=1, max_length=120)
    parent_id: int | None = Field(default=None, gt=0)
    plate: str = Field(default="", max_length=16)


class CatalogEntry(CatalogInput):
    id: int
    kind: CatalogKind
