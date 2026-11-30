import { emptyTransfer } from '../tripFactory';
import {
  isTransferFilled,
  parseTransferMode,
  transferModeLabel,
  transferSummary,
} from '../transferMode';

describe('transferMode', () => {
  it('parses known modes and defaults to rideshare', () => {
    expect(parseTransferMode('friend')).toBe('friend');
    expect(parseTransferMode('self_drive')).toBe('self_drive');
    expect(parseTransferMode('nope')).toBe('rideshare');
  });

  it('labels and summarizes transfers', () => {
    expect(transferModeLabel('transit')).toBe('大眾交通');
    const transfer = emptyTransfer();
    transfer.mode = 'friend';
    transfer.friendName = '阿明';
    transfer.friendPhone = '0912345678';
    expect(isTransferFilled(transfer)).toBe(true);
    expect(transferSummary(transfer)).toContain('親朋接送');
    expect(transferSummary(transfer)).toContain('阿明');
  });
});
