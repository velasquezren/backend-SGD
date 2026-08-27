-- Fixed-role RBAC replaces the dynamic Role/Permission/RolePermission/UserRole
-- tables with a plain enum column on User. See docs/adr/0005-fixed-roles.md.
-- CASCADE drops the now-orphaned FK constraints on these tables along with
-- them — nothing else references role_permissions/user_roles/permissions/roles.

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('SOLICITANTE', 'REVISOR', 'ADMINISTRADOR');

-- AlterTable
ALTER TABLE "users" ADD COLUMN "role" "Role" NOT NULL DEFAULT 'SOLICITANTE';

-- DropTable
DROP TABLE "role_permissions" CASCADE;
DROP TABLE "user_roles" CASCADE;
DROP TABLE "permissions" CASCADE;
DROP TABLE "roles" CASCADE;
