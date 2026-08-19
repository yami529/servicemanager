import { prisma } from "../lib/db/prisma";

async function main() {
  const stepId = 'cmjbgo55v000imp28h42ymzow';
  const step = await prisma.workflowStep.findUnique({
    where: { id: stepId },
    include: {
        workflow: true
    }
  });

  if (!step) {
    console.log('Step not found');
  } else {
    console.log(JSON.stringify(step, null, 2));
  }
}

main().catch(console.error).finally(() => prisma.$disconnect());
