export function createRealtimeService(io = null) {
  let socketServer = io;

  return {
    attach(server) {
      socketServer = server;
    },

    checkin(eventId, { student, checkedInAt }, headcount) {
      if (!socketServer) return;
      const room = `event:${eventId}`;
      socketServer.to(room).emit('headcount:update', { eventId, headcount });
      socketServer.to(room).emit('checkin:new', { student, checkedInAt });
    },

    eventEnded(eventId, finalCount) {
      if (!socketServer) return;
      socketServer.to(`event:${eventId}`).emit('event:ended', { eventId, finalCount });
    },
  };
}
