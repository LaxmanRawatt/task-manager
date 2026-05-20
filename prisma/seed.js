import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { ensureDatabase, prisma } from '../server/database.js';

async function main() {
  await ensureDatabase();
  const passwordHash = await bcrypt.hash('password123', 12);
  const admin = await prisma.user.upsert({
    where: { email: 'admin@example.com' },
    update: {},
    create: { name: 'Admin User', email: 'admin@example.com', passwordHash, role: 'ADMIN' }
  });
  const member = await prisma.user.upsert({
    where: { email: 'member@example.com' },
    update: {},
    create: { name: 'Member User', email: 'member@example.com', passwordHash, role: 'MEMBER' }
  });

  const project = await prisma.project.create({
    data: {
      name: 'Website Relaunch',
      description: 'Coordinate launch tasks and owners.',
      members: {
        create: [
          { userId: admin.id, role: 'OWNER' },
          { userId: member.id, role: 'MEMBER' }
        ]
      },
      tasks: {
        create: [
          {
            title: 'Finalize dashboard UI',
            description: 'Polish responsive states and empty screens.',
            priority: 'HIGH',
            status: 'IN_PROGRESS',
            dueDate: new Date(Date.now() + 86400000 * 2),
            assigneeId: member.id,
            createdById: admin.id
          },
          {
            title: 'Prepare launch checklist',
            priority: 'MEDIUM',
            status: 'TODO',
            dueDate: new Date(Date.now() - 86400000),
            assigneeId: admin.id,
            createdById: admin.id
          }
        ]
      }
    }
  });

  console.log(`Seeded ${project.name}. Login with admin@example.com / password123`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
