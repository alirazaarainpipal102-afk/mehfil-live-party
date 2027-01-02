import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { Me, UserOnly, type UserCtx } from '../common/access.js';
import { Limiter } from '../common/limiter.js';
import { text } from '../common/text.js';
import { picturePath } from '../social/pictures.js';
import { CATEGORIES, EMOJI, PERSON_ACTIONS, Rooms } from './rooms.service.js';

const uuid = z.uuid(), id = { schema: uuid };
export const roomFields = {
  title: text(3, 60), category: z.enum(CATEGORIES), announcement: text(0, 500), visibility: z.enum(['public', 'password', 'invite']),
  password: z.string().min(4).max(20), seatCount: z.number().int().min(1).max(32), seatPermission: z.enum(['open', 'request', 'moderators']),
};
const create = z.object({ ...roomFields, announcement: roomFields.announcement.optional(), password: roomFields.password.optional(), seatPermission: roomFields.seatPermission.default('open') }).strict();
const patch = z.object({ ...roomFields, coverUrl: picturePath, backgroundUrl: picturePath }).partial().strict();
const search = z.object({ category: z.enum(CATEGORIES).optional(), sort: z.enum(['hot', 'new']).default('hot'), q: z.string().trim().max(60).default(''), offset: z.coerce.number().int().min(0).max(2000).default(0), limit: z.coerce.number().int().min(1).max(50).default(30) });
const join = z.object({ password: z.string().max(20).optional() }).strict();
const position = z.number().int().min(1).max(32);
const seat = z.discriminatedUnion('action', [
  z.object({ action: z.enum(['take', 'lock', 'unlock']), position }).strict(),
  z.object({ action: z.enum(['leave', 'mute', 'unmute', 'request', 'cancel_request', 'accept_invite']) }).strict(),
  z.object({ action: z.enum(['mute_user', 'unmute_user', 'remove', 'invite', 'accept', 'decline']), userId: uuid }).strict(),
]);
const person = z.object({ action: z.enum(PERSON_ACTIONS) }).strict();
const invite = z.object({ publicId: z.number().int().positive() }).strict();
const say = z.object({ body: text(1, 500) }).strict();
const emoji = z.object({ emoji: z.enum(EMOJI) }).strict();
const messageId = z.coerce.number().int().positive();

@ApiTags('Rooms') @ApiBearerAuth()
@Controller('v1/rooms')
export class RoomsController {
  constructor(@Inject(Rooms) private readonly rooms: Rooms, @Inject(Limiter) private readonly limiter: Limiter) {}

  /** Open rooms: the busiest first, or the newest. */
  @Get() @UserOnly()
  list(@Me() me: UserCtx, @Query({ schema: search }) q: z.output<typeof search>) { return this.rooms.list(me.id, q); }
  @Get('mine') @UserOnly()
  mine(@Me() me: UserCtx) { return this.rooms.mine(me.id); }
  /** Microphone counts a room may have now. */
  @Get('layouts') @UserOnly()
  layouts() { return this.rooms.layouts(); }

  @Post() @UserOnly()
  async create(@Me() me: UserCtx, @Body({ schema: create }) b: z.output<typeof create>) {
    await this.limiter.hit(`roomnew:${me.id}`, 10, 3600);
    return this.rooms.create(me.id, b);
  }
  @Patch(':id') @UserOnly() @HttpCode(204)
  update(@Me() me: UserCtx, @Param('id', id) room: string, @Body({ schema: patch }) b: z.output<typeof patch>) { return this.rooms.update(room, me.id, b); }
  @Delete(':id') @UserOnly() @HttpCode(204)
  close(@Me() me: UserCtx, @Param('id', id) room: string) { return this.rooms.close(room, me.id); }

  /** Enters the room, leaving any other one. Then open the live connection at /v1/live within a minute, or the stay ends. */
  @Post(':id/join') @UserOnly() @HttpCode(200)
  join(@Me() me: UserCtx, @Param('id', id) room: string, @Body({ schema: join }) b: z.output<typeof join>) { return this.rooms.join(me.id, room, b.password); }
  @Post(':id/leave') @UserOnly() @HttpCode(204)
  leave(@Me() me: UserCtx, @Param('id', id) room: string) { return this.rooms.leave(me.id, room); }

  @Get(':id/people') @UserOnly()
  people(@Me() me: UserCtx, @Param('id', id) room: string) { return this.rooms.people(room, me.id); }
  /** Coin value of the gifts sent in this room, all time and today, and who sent and received the most today. */
  @Get(':id/gifts') @UserOnly()
  gifts(@Me() me: UserCtx, @Param('id', id) room: string) { return this.rooms.gifts(room, me.id); }
  @Get(':id/banned') @UserOnly()
  banned(@Me() me: UserCtx, @Param('id', id) room: string) { return this.rooms.banned(room, me.id); }
  @Post(':id/people/:userId') @UserOnly() @HttpCode(204)
  person(@Me() me: UserCtx, @Param('id', id) room: string, @Param('userId', id) target: string, @Body({ schema: person }) b: z.output<typeof person>) { return this.rooms.person(room, me.id, target, b.action); }
  @Post(':id/invites') @UserOnly() @HttpCode(200)
  async invite(@Me() me: UserCtx, @Param('id', id) room: string, @Body({ schema: invite }) b: z.output<typeof invite>) {
    await this.limiter.hit(`roominvite:${me.id}`, 60, 3600);
    return this.rooms.invite(room, me.id, b.publicId);
  }

  @Post(':id/seats') @UserOnly() @HttpCode(204)
  seat(@Me() me: UserCtx, @Param('id', id) room: string, @Body({ schema: seat }) b: z.output<typeof seat>) { return this.rooms.seat(room, me.id, b); }
  /** A 15-minute pass for the voice service. Ask again after taking or leaving a microphone. */
  @Post(':id/voice') @UserOnly() @HttpCode(200)
  voice(@Me() me: UserCtx, @Param('id', id) room: string) { return this.rooms.voicePass(room, me.id); }

  @Post(':id/messages') @UserOnly()
  say(@Me() me: UserCtx, @Param('id', id) room: string, @Body({ schema: say }) b: z.output<typeof say>) { return this.rooms.say(room, me.id, b.body); }
  /** Everybody in the room sees it for a moment as the live event `emoji`. */
  @Post(':id/emoji') @UserOnly() @HttpCode(204)
  emoji(@Me() me: UserCtx, @Param('id', id) room: string, @Body({ schema: emoji }) b: z.output<typeof emoji>) { return this.rooms.emoji(room, me.id, b.emoji); }
  @Delete(':id/messages/:messageId') @UserOnly() @HttpCode(204)
  unsay(@Me() me: UserCtx, @Param('id', id) room: string, @Param('messageId', { schema: messageId }) message: number) { return this.rooms.unsay(room, me.id, message); }
}
