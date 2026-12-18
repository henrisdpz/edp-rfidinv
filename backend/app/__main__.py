import asyncio
from getpass import getpass

from fastapi import HTTPException
from pydantic import ValidationError

from .main import PRIMARY_ADMIN, Credentials, app, create_user, lifespan


async def provision_admin():
    password = getpass(f"Senha inicial para {PRIMARY_ADMIN.upper()}: ")
    if password != getpass("Confirme a senha: "):
        raise SystemExit("As senhas não coincidem.")
    try:
        credentials = Credentials(username=PRIMARY_ADMIN, password=password)
        async with lifespan(app):
            create_user(credentials, "admin", allow_primary=True)
    except ValidationError:
        raise SystemExit("Use uma senha de 8 a 128 caracteres.") from None
    except HTTPException as error:
        raise SystemExit(error.detail) from None
    print(f"Conta {PRIMARY_ADMIN.upper()} criada como administradora.")


if __name__ == "__main__":
    asyncio.run(provision_admin())
