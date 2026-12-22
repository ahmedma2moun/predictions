import { prisma } from '@/lib/prisma';
import { Prisma } from '@prisma/client';

export class MatchChannelRepository {
  static findMany<T extends Prisma.MatchChannelFindManyArgs>(args: Prisma.SelectSubset<T, Prisma.MatchChannelFindManyArgs>) {
    return prisma.matchChannel.findMany(args);
  }

  /** Replaces every stored channel for a match in one transaction. */
  static replaceForMatch(matchId: number, rows: Prisma.MatchChannelCreateManyInput[]) {
    return prisma.$transaction([
      prisma.matchChannel.deleteMany({ where: { matchId } }),
      prisma.matchChannel.createMany({ data: rows, skipDuplicates: true }),
    ]);
  }
}
