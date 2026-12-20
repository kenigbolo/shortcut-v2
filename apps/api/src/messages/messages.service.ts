import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Conversation, Message, Prisma, Role, User } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';

export type UserSummary = { id: string; username: string; role: Role };

export type MessageView = {
  id: string;
  conversationId: string;
  senderId: string;
  body: string;
  createdAt: string;
  readAt: string | null;
};

export type ConversationView = {
  id: string;
  dealId: string | null;
  otherUser: UserSummary;
  lastMessage: { body: string; senderId: string; createdAt: string } | null;
  unreadCount: number;
  lastMessageAt: string | null;
  createdAt: string;
  updatedAt: string;
};

type ConversationWithUsers = Conversation & {
  participantA: Pick<User, 'id' | 'username' | 'role'>;
  participantB: Pick<User, 'id' | 'username' | 'role'>;
};

const USER_SUMMARY_SELECT = { id: true, username: true, role: true } as const;

@Injectable()
export class MessagesService {
  constructor(private readonly prisma: PrismaService) {}

  async getOrCreate(
    userId: string,
    dto: { userId: string; dealId?: string },
  ): Promise<ConversationView> {
    if (dto.userId === userId) {
      throw new BadRequestException('Cannot create a conversation with yourself');
    }

    const target = await this.prisma.user.findUnique({
      where: { id: dto.userId },
      select: USER_SUMMARY_SELECT,
    });
    if (!target) {
      throw new NotFoundException('User not found');
    }

    let dealId: string | null = null;
    if (dto.dealId !== undefined) {
      const deal = await this.prisma.deal.findUnique({
        where: { id: dto.dealId },
        select: { id: true, buyerId: true, sellerId: true },
      });
      if (
        !deal ||
        !(
          (deal.buyerId === userId && deal.sellerId === dto.userId) ||
          (deal.sellerId === userId && deal.buyerId === dto.userId)
        )
      ) {
        // existence-hiding: missing deal, caller not participant, or target not counterparty
        throw new NotFoundException('Deal not found');
      }
      dealId = deal.id;
    }

    const [participantAId, participantBId] = [userId, dto.userId].sort();

    const existing = await this.prisma.conversation.findUnique({
      where: {
        participantAId_participantBId: { participantAId, participantBId },
      },
      include: {
        participantA: { select: USER_SUMMARY_SELECT },
        participantB: { select: USER_SUMMARY_SELECT },
      },
    });

    if (existing) {
      const convo =
        dealId && !existing.dealId
          ? await this.prisma.conversation.update({
              where: { id: existing.id },
              data: { dealId },
              include: {
                participantA: { select: USER_SUMMARY_SELECT },
                participantB: { select: USER_SUMMARY_SELECT },
              },
            })
          : existing;
      return this.hydrateConversationView(convo, userId);
    }

    try {
      const created = await this.prisma.conversation.create({
        data: {
          participantAId,
          participantBId,
          dealId,
        },
        include: {
          participantA: { select: USER_SUMMARY_SELECT },
          participantB: { select: USER_SUMMARY_SELECT },
        },
      });
      return this.hydrateConversationView(created, userId);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const raced = await this.prisma.conversation.findUnique({
          where: {
            participantAId_participantBId: { participantAId, participantBId },
          },
          include: {
            participantA: { select: USER_SUMMARY_SELECT },
            participantB: { select: USER_SUMMARY_SELECT },
          },
        });
        if (!raced) throw error;
        return this.hydrateConversationView(raced, userId);
      }
      throw error;
    }
  }

  async listForUser(userId: string): Promise<ConversationView[]> {
    const conversations = await this.prisma.conversation.findMany({
      where: {
        OR: [{ participantAId: userId }, { participantBId: userId }],
      },
      include: {
        participantA: { select: USER_SUMMARY_SELECT },
        participantB: { select: USER_SUMMARY_SELECT },
        messages: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { body: true, senderId: true, createdAt: true },
        },
      },
      orderBy: [
        { lastMessageAt: { sort: 'desc', nulls: 'last' } },
        { updatedAt: 'desc' },
      ],
    });

    if (conversations.length === 0) return [];

    const ids = conversations.map((c) => c.id);
    const unread = await this.prisma.message.groupBy({
      by: ['conversationId'],
      where: {
        conversationId: { in: ids },
        senderId: { not: userId },
        readAt: null,
      },
      _count: { _all: true },
    });
    const unreadByConversation = new Map(
      unread.map((row) => [row.conversationId, row._count._all]),
    );

    return conversations.map((c) => {
      const last = c.messages[0] ?? null;
      return this.toConversationView(
        c,
        userId,
        last
          ? {
              body: last.body,
              senderId: last.senderId,
              createdAt: last.createdAt.toISOString(),
            }
          : null,
        unreadByConversation.get(c.id) ?? 0,
      );
    });
  }

  async listMessages(
    conversationId: string,
    userId: string,
  ): Promise<MessageView[]> {
    await this.assertParticipant(conversationId, userId);
    const messages = await this.prisma.message.findMany({
      where: { conversationId },
      orderBy: { createdAt: 'asc' },
    });
    return messages.map(toMessageView);
  }

  async send(
    conversationId: string,
    userId: string,
    body: string,
  ): Promise<MessageView> {
    await this.assertParticipant(conversationId, userId);
    const now = new Date();
    const [message] = await this.prisma.$transaction([
      this.prisma.message.create({
        data: {
          conversationId,
          senderId: userId,
          body,
        },
      }),
      this.prisma.conversation.update({
        where: { id: conversationId },
        data: { lastMessageAt: now },
      }),
    ]);
    return toMessageView(message);
  }

  async markRead(
    conversationId: string,
    userId: string,
  ): Promise<{ ok: true; unreadCount: 0 }> {
    await this.assertParticipant(conversationId, userId);
    await this.prisma.message.updateMany({
      where: {
        conversationId,
        senderId: { not: userId },
        readAt: null,
      },
      data: { readAt: new Date() },
    });
    return { ok: true, unreadCount: 0 };
  }

  private async assertParticipant(
    conversationId: string,
    userId: string,
  ): Promise<ConversationWithUsers> {
    const conversation = await this.prisma.conversation.findUnique({
      where: { id: conversationId },
      include: {
        participantA: { select: USER_SUMMARY_SELECT },
        participantB: { select: USER_SUMMARY_SELECT },
      },
    });
    if (
      !conversation ||
      (conversation.participantAId !== userId &&
        conversation.participantBId !== userId)
    ) {
      throw new NotFoundException('Conversation not found');
    }
    return conversation;
  }

  private async hydrateConversationView(
    conversation: ConversationWithUsers,
    viewerId: string,
  ): Promise<ConversationView> {
    const [last, unreadCount] = await Promise.all([
      this.prisma.message.findFirst({
        where: { conversationId: conversation.id },
        orderBy: { createdAt: 'desc' },
        select: { body: true, senderId: true, createdAt: true },
      }),
      this.prisma.message.count({
        where: {
          conversationId: conversation.id,
          senderId: { not: viewerId },
          readAt: null,
        },
      }),
    ]);

    return this.toConversationView(
      conversation,
      viewerId,
      last
        ? {
            body: last.body,
            senderId: last.senderId,
            createdAt: last.createdAt.toISOString(),
          }
        : null,
      unreadCount,
    );
  }

  private toConversationView(
    conversation: ConversationWithUsers,
    viewerId: string,
    lastMessage: { body: string; senderId: string; createdAt: string } | null,
    unreadCount: number,
  ): ConversationView {
    const otherUser =
      conversation.participantAId === viewerId
        ? conversation.participantB
        : conversation.participantA;
    return {
      id: conversation.id,
      dealId: conversation.dealId ?? null,
      otherUser: {
        id: otherUser.id,
        username: otherUser.username,
        role: otherUser.role,
      },
      lastMessage,
      unreadCount,
      lastMessageAt: conversation.lastMessageAt
        ? conversation.lastMessageAt.toISOString()
        : null,
      createdAt: conversation.createdAt.toISOString(),
      updatedAt: conversation.updatedAt.toISOString(),
    };
  }
}

function toMessageView(message: Message): MessageView {
  return {
    id: message.id,
    conversationId: message.conversationId,
    senderId: message.senderId,
    body: message.body,
    createdAt: message.createdAt.toISOString(),
    readAt: message.readAt ? message.readAt.toISOString() : null,
  };
}
