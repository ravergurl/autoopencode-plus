import { describe, expect, it } from 'vitest';
import {
  detectOpenCodeExit,
  isOpenCodeExitOutput,
  isOpenCodeBusyOutput,
  isOpenCodeIdleOutput,
  detectOpenCodeBusyState,
  extractOpenCodeSessionId,
  extractRateLimitReset,
  extractOAuthToken,
  extractEmail,
  hasRateLimitMessage,
  hasOAuthToken,
} from '../output-parser';

describe('output-parser', () => {
  describe('detectOpenCodeExit', () => {
    describe('should detect shell prompts (OpenCode has exited)', () => {
      const shellPrompts = [
        // user@hostname patterns
        { input: 'user@hostname:~$ ', desc: 'bash: user@hostname:~$' },
        { input: 'user@host:~/projects$ ', desc: 'bash with path' },
        { input: 'root@server:/var/log# ', desc: 'root prompt' },
        { input: 'dev@localhost:~ % ', desc: 'zsh style' },

        // Bracket prompts
        { input: '[user@host directory]$ ', desc: 'bracket prompt' },
        { input: '  [user@host ~]$ ', desc: 'bracket prompt with leading space' },

        // Virtual environment prompts
        { input: '(venv) user@host:~$ ', desc: 'venv prompt' },
        { input: '(base) $ ', desc: 'conda base prompt' },
        { input: '(myenv) ~/projects $ ', desc: 'venv with path' },

        // Starship/Oh-My-Zsh prompts
        { input: '❯ ', desc: 'starship arrow' },
        { input: '  ❯ ', desc: 'starship with space' },
        { input: '➜ ', desc: 'oh-my-zsh arrow' },
        { input: 'λ ', desc: 'lambda prompt' },

        // Fish shell prompts
        { input: '~/projects> ', desc: 'fish path prompt' },
        { input: '/home/user> ', desc: 'fish absolute path' },

        // Git branch prompts
        { input: '(main) $ ', desc: 'git branch prompt' },
        { input: '[feature/test] > ', desc: 'git branch in brackets' },

        // Simple hostname prompts
        { input: 'hostname$ ', desc: 'simple hostname$' },
        { input: 'myserver% ', desc: 'hostname with %' },

        // Explicit exit messages
        { input: 'Goodbye!', desc: 'goodbye message' },
        { input: 'Session ended', desc: 'session ended' },
        { input: 'Exiting OpenCode', desc: 'exiting opencode' },
      ];

      it.each(shellPrompts)('detects: $desc', ({ input }) => {
        expect(detectOpenCodeExit(input)).toBe(true);
      });
    });

    describe('should NOT detect these as exit (OpenCode is still active or these are OpenCode output)', () => {
      const notExitPatterns = [
        // OpenCode's idle prompt
        { input: '> ', desc: 'OpenCode idle prompt (just >)' },
        { input: '\n> ', desc: 'OpenCode idle prompt after newline' },

        // OpenCode busy indicators
        { input: '● Working on your request...', desc: 'OpenCode bullet point' },
        { input: 'Loading...', desc: 'OpenCode loading' },
        { input: 'Read(/path/to/file.ts)', desc: 'OpenCode tool execution' },

        // Content that could false-positive match if not anchored
        { input: 'The path is ~/config $HOME', desc: 'path in explanation (should NOT match)' },
        { input: 'Use arr[index] to access elements', desc: 'array access in explanation' },
        { input: 'See the arrow → for details', desc: 'arrow in text' },
        { input: 'File path: ~/projects/test.js', desc: 'file path mid-line' },
        { input: 'Contact user@example.com for help', desc: 'email in text (mid-line)' },
        { input: 'user@example.com: please review this', desc: 'email at line start with colon (should NOT match)' },
        { input: 'admin@company.org: check the logs', desc: 'email at line start with text after colon' },
        { input: 'The variable $HOME is set to /Users/dev', desc: 'shell var in explanation' },
        { input: 'Example: (main) branch is default', desc: 'branch name in explanation' },

        // Progress indicators
        { input: '[Opus 4] 50%', desc: 'Opus progress' },
        { input: '███████░░░ 70%', desc: 'progress bar' },
      ];

      it.each(notExitPatterns)('ignores: $desc', ({ input }) => {
        expect(detectOpenCodeExit(input)).toBe(false);
      });
    });

    describe('should return false when OpenCode is busy even if shell-like patterns appear', () => {
      it('returns false when busy indicators present with shell pattern', () => {
        // This tests the guard in detectOpenCodeExit that checks busy state first
        const mixedOutput = '● Processing...\nuser@host:~$ ';
        expect(detectOpenCodeExit(mixedOutput)).toBe(false);
      });
    });
  });

  describe('isOpenCodeExitOutput', () => {
    it('detects user@hostname pattern at line start', () => {
      expect(isOpenCodeExitOutput('user@hostname:~$ ')).toBe(true);
      expect(isOpenCodeExitOutput('dev@server:/home$ ')).toBe(true);
    });

    it('does not match user@hostname in middle of line', () => {
      // With the line-start anchor, this should NOT match
      expect(isOpenCodeExitOutput('Contact user@hostname.com for help')).toBe(false);
    });

    it('detects goodbye message', () => {
      expect(isOpenCodeExitOutput('Goodbye!')).toBe(true);
      expect(isOpenCodeExitOutput('Goodbye')).toBe(true);
    });

    it('detects session ended', () => {
      expect(isOpenCodeExitOutput('Session ended')).toBe(true);
    });
  });

  describe('isOpenCodeBusyOutput', () => {
    const busyPatterns = [
      '● Here is my response',
      'Read(/path/to/file.ts)',
      'Write(/output.json)',
      'Loading...',
      'Thinking...',
      'Analyzing...',
      '[Opus 4] 25%',
      '[Sonnet 3.5] 50%',
      '██████░░░░',
    ];

    it.each(busyPatterns)('detects busy pattern: %s', (input) => {
      expect(isOpenCodeBusyOutput(input)).toBe(true);
    });

    it('returns false for normal text', () => {
      expect(isOpenCodeBusyOutput('Hello, how can I help?')).toBe(false);
    });
  });

  describe('isOpenCodeIdleOutput', () => {
    it('detects OpenCode idle prompt', () => {
      expect(isOpenCodeIdleOutput('> ')).toBe(true);
      expect(isOpenCodeIdleOutput('\n> ')).toBe(true);
      expect(isOpenCodeIdleOutput('  >  ')).toBe(true);
    });

    it('returns false for non-idle output', () => {
      expect(isOpenCodeIdleOutput('Hello')).toBe(false);
      expect(isOpenCodeIdleOutput('● Working')).toBe(false);
    });
  });

  describe('detectOpenCodeBusyState', () => {
    it('returns "busy" when busy indicators present', () => {
      expect(detectOpenCodeBusyState('● Thinking...')).toBe('busy');
      expect(detectOpenCodeBusyState('Loading...')).toBe('busy');
    });

    it('returns "idle" when idle prompt present and no busy indicators', () => {
      expect(detectOpenCodeBusyState('> ')).toBe('idle');
    });

    it('returns null when no state change detected', () => {
      expect(detectOpenCodeBusyState('Hello')).toBe(null);
    });

    it('prioritizes busy over idle', () => {
      // If both patterns present, busy should win
      expect(detectOpenCodeBusyState('● Working\n> ')).toBe('busy');
    });
  });

  describe('extractOpenCodeSessionId', () => {
    it('extracts session ID from "Session ID: xxx" format', () => {
      expect(extractOpenCodeSessionId('Session ID: abc123')).toBe('abc123');
      expect(extractOpenCodeSessionId('Session: xyz789')).toBe('xyz789');
    });

    it('extracts session ID from "Resuming session: xxx"', () => {
      expect(extractOpenCodeSessionId('Resuming session: sess_456')).toBe('sess_456');
    });

    it('returns null when no session ID found', () => {
      expect(extractOpenCodeSessionId('Hello world')).toBe(null);
    });
  });

  describe('extractRateLimitReset', () => {
    it('extracts rate limit reset time', () => {
      expect(extractRateLimitReset('Limit reached · resets Dec 17 at 6am (Europe/Oslo)')).toBe('Dec 17 at 6am (Europe/Oslo)');
      expect(extractRateLimitReset('Limit reached • resets Jan 1 at noon')).toBe('Jan 1 at noon');
    });

    it('returns null when no rate limit message', () => {
      expect(extractRateLimitReset('Normal output')).toBe(null);
    });
  });

  describe('hasRateLimitMessage', () => {
    it('returns true when rate limit message present', () => {
      expect(hasRateLimitMessage('Limit reached · resets tomorrow')).toBe(true);
    });

    it('returns false when no rate limit message', () => {
      expect(hasRateLimitMessage('Normal text')).toBe(false);
    });
  });

  describe('extractOAuthToken', () => {
    it('extracts OAuth token', () => {
      const token = 'sk-ant-oat01-abc123_XYZ';
      expect(extractOAuthToken(`Token: ${token}`)).toBe(token);
    });

    it('returns null when no token present', () => {
      expect(extractOAuthToken('No token here')).toBe(null);
    });
  });

  describe('hasOAuthToken', () => {
    it('returns true when OAuth token present', () => {
      expect(hasOAuthToken('sk-ant-oat01-test123')).toBe(true);
    });

    it('returns false when no token', () => {
      expect(hasOAuthToken('No token')).toBe(false);
    });
  });

  describe('extractEmail', () => {
    it('extracts email from "email:" format', () => {
      expect(extractEmail('email: user@example.com')).toBe('user@example.com');
      expect(extractEmail('email:dev@company.org')).toBe('dev@company.org');
    });

    it('extracts email with whitespace after "email"', () => {
      expect(extractEmail('email  test@domain.com')).toBe('test@domain.com');
    });

    it('returns null when no email found', () => {
      expect(extractEmail('No email here')).toBe(null);
    });

    it('extracts email from "Authenticated as" with space before email', () => {
      // The pattern includes space after "as" to match OpenCode CLI output
      expect(extractEmail('Authenticated as user@example.com')).toBe('user@example.com');
    });
  });
});
