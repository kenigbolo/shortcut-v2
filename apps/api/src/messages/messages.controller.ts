import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { CreateConversationDto } from './dto/create-conversation.dto.js';
import { CreateMessageDto } from './dto/create-message.dto.js';
import {
  ConversationView,
  MessagesService,
  MessageView,
} from './messages.service.js';

@Controller('conversations')
export class MessagesController {
  constructor(private readonly messages: MessagesService) {}

  @Post()
  create(
    @CurrentUser() user: { id: string },
    @Body() dto: CreateConversationDto,
  ): Promise<ConversationView> {
    return this.messages.getOrCreate(user.id, dto);
  }

  @Get()
  list(@CurrentUser() user: { id: string }): Promise<ConversationView[]> {
    return this.messages.listForUser(user.id);
  }

  @Get(':id/messages')
  listMessages(
    @Param('id') id: string,
    @CurrentUser() user: { id: string },
  ): Promise<MessageView[]> {
    return this.messages.listMessages(id, user.id);
  }

  @Post(':id/messages')
  send(
    @Param('id') id: string,
    @CurrentUser() user: { id: string },
    @Body() dto: CreateMessageDto,
  ): Promise<MessageView> {
    return this.messages.send(id, user.id, dto.body);
  }

  @Post(':id/read')
  @HttpCode(200)
  markRead(
    @Param('id') id: string,
    @CurrentUser() user: { id: string },
  ): Promise<{ ok: true; unreadCount: 0 }> {
    return this.messages.markRead(id, user.id);
  }
}
