// Colours chosen in code (inline styles) follow the theme tokens and keep today's colour as the fallback (work item
// 2026-12-04_four-new-themes-level-9-and-more, Phase 9).
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import React from 'react';
import UserScriptSandboxModal from './UserScriptSandboxModal';

jest.mock('../features/auth/siteApi', () => ({
  SITE_ORIGIN: 'http://localhost:5000',
  siteApiBase: () => '/api/site',
}));

beforeEach(() => window.localStorage.clear());

describe('UserScriptSandboxModal: inline colours read theme tokens', () => {
  it('the filter box and its divider use the tint and shade tokens, with the old white and black as fallbacks', () => {
    render(<UserScriptSandboxModal isOpen onClose={jest.fn()} connectionId="dsl-mud" />);
    const filter = screen.getByPlaceholderText(/^Filter \(live\)/);

    const own = filter.getAttribute('style') ?? '';
    expect(own).toContain('rgb(var(--sa-ui-tint-rgb, 255 255 255) / 0.15)');
    expect(own).toContain('rgb(var(--sa-ui-shade-rgb, 0 0 0) / 0.2)');
    expect(own).not.toMatch(/rgba\(/);

    const divider = filter.parentElement?.getAttribute('style') ?? '';
    expect(divider).toContain('rgb(var(--sa-ui-tint-rgb, 255 255 255) / 0.08)');
  });
});
