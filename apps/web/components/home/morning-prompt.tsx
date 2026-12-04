import { prisma } from '@/lib/db';
import { auth } from '@/auth';
import { MorningPromptCard } from './morning-prompt-card';

/** 直近の夢があれば「今朝のお題」カードを出す。無ければ何も描かない。 */
export async function MorningPrompt() {
  const session = await auth();
  if (!session?.user?.id) return null;

  const dream = await prisma.dream.findFirst({
    where: { userId: session.user.id },
    orderBy: { date: 'desc' },
    select: { id: true, title: true, date: true },
  });
  if (!dream) return null;

  return (
    <MorningPromptCard
      dreamId={dream.id}
      dreamTitle={dream.title}
      dreamDateKey={dream.date.toISOString().split('T')[0]}
    />
  );
}
