import type { RealtimeChannel } from '@/services/realtime/types/realtime-channel.types';
import type { CubsSocket, CubsSocketServer } from '@/services/realtime/types/socket.types';

const room = (userId: string) => 'chat:user:' + userId;

export class ChatChannel implements RealtimeChannel {
  readonly id = 'chat';
  readonly clientEvents = [];
  readonly serverEvents = ['chat-changed'] as const;
  private io: CubsSocketServer | null = null;

  attach(io: CubsSocketServer) {
    this.io = io;
  }

  register(socket: CubsSocket) {
    void socket.join(room(socket.data.userId));
  }

  publish(userIds: string[], conversationId: string) {
    if (userIds.length) this.io?.to(userIds.map(room)).emit('chat-changed', { conversationId });
  }
}

export const chatChannel = new ChatChannel();
