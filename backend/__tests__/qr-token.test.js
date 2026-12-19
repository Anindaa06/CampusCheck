import { AppError } from '../errors/app-error.js';
import { createQrTokenService } from '../src/services/qrToken.js';

describe('QR token service', () => {
  const secret = 'unit-test-qr-secret-that-is-at-least-32-bytes';
  const eventId = 'event-123';
  let clockState;
  let tokens;

  beforeEach(() => {
    clockState = { now: 1_800_000_000_000 };
    tokens = createQrTokenService({ secret, windowSeconds: 20, clock: () => clockState.now });
  });

  it('generates a signed token and verifies its event and window', () => {
    const generated = tokens.generate(eventId);

    expect(generated.token.split('.')).toHaveLength(3);
    expect(tokens.verify(generated.token)).toEqual({ eventId, window: generated.window });
  });

  it('accepts the previous window and rejects tokens two windows old using the injected clock', () => {
    const generated = tokens.generate(eventId);
    clockState.now += 20_000;
    expect(tokens.verify(generated.token)).toEqual({ eventId, window: generated.window });

    clockState.now += 20_000;
    expect(() => tokens.verify(generated.token)).toThrow(
      expect.objectContaining({ statusCode: 410 }),
    );
  });

  it('rejects a malformed token and a token with a modified signature', () => {
    expect(() => tokens.verify('not-a-qr-token')).toThrow(AppError);
    const generated = tokens.generate(eventId);
    const tampered = `${generated.token.slice(0, -1)}${generated.token.endsWith('0') ? '1' : '0'}`;
    expect(() => tokens.verify(tampered)).toThrow(/signature/i);
  });
});
