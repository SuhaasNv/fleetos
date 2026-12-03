import { parseArgs } from 'node:util';
import { v7 as uuidv7 } from 'uuid';
import { z } from 'zod';
import { PrismaClient } from '../generated/prisma';

/**
 * Creates (or promotes) a platform admin in the SUPER_ADMIN group. Safe to run again: it never
 * creates a second user or role. A new admin has no password; they choose one with "Forgot password".
 * Returns the user id.
 */
export async function createAdmin(
  prisma: PrismaClient,
  input: { email: string; name: string },
): Promise<string> {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.user.findUnique({
      where: { email: input.email },
      include: { roles: true, adminGroups: true },
    });
    const id = existing?.id ?? uuidv7();
    const alreadyAdmin =
      existing?.roles.some((r) => r.role === 'PLATFORM_ADMIN') &&
      existing.adminGroups.some((g) => g.adminGroup === 'SUPER_ADMIN');
    // An admin is not also a customer (owner decision 2026-12-03); also cleans up admins promoted earlier.
    await tx.roleAssignment.deleteMany({
      where: { userId: id, role: 'CUSTOMER' },
    });
    if (alreadyAdmin) return id;
    if (!existing) {
      await tx.user.create({
        data: {
          id,
          email: input.email,
          fullName: input.name,
          emailVerifiedAt: new Date(),
        },
      });
    }
    await tx.roleAssignment.upsert({
      where: { userId_role: { userId: id, role: 'PLATFORM_ADMIN' } },
      create: { userId: id, role: 'PLATFORM_ADMIN' },
      update: {},
    });
    await tx.adminGroupMember.upsert({
      where: { userId_adminGroup: { userId: id, adminGroup: 'SUPER_ADMIN' } },
      create: { userId: id, adminGroup: 'SUPER_ADMIN' },
      update: {},
    });
    await tx.auditRecord.create({
      data: {
        id: uuidv7(),
        service: 'identity-service',
        actorId: id,
        actorType: 'SYSTEM',
        action: 'user.admin_created',
        resourceType: 'user',
        resourceId: id,
      },
    });
    return id;
  });
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      email: { type: 'string' },
      name: { type: 'string' },
    },
  });
  const input = z
    .object({
      email: z.string().trim().toLowerCase().pipe(z.email()),
      name: z.string().trim().min(1).max(100),
    })
    .parse(values);
  const prisma = new PrismaClient();
  try {
    process.stdout.write(`${await createAdmin(prisma, input)}\n`);
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  main().catch((error: unknown) => {
    process.stderr.write(
      `${error instanceof Error ? error.message : 'admin:create failed'}\n`,
    );
    process.exit(1);
  });
}
