import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext.jsx';
import ScanPage from './ScanPage.jsx';

const { apiRequestMock, scannerStartMock, scannerStopMock, scannerClearMock } = vi.hoisted(() => ({
  apiRequestMock: vi.fn(),
  scannerStartMock: vi.fn(),
  scannerStopMock: vi.fn(),
  scannerClearMock: vi.fn(),
}));

vi.mock('../api/client.js', () => ({
  apiRequest: apiRequestMock,
  ApiError: class ApiError extends Error {
    constructor(message, status) { super(message); this.status = status; }
  },
}));

vi.mock('html5-qrcode', () => ({
  Html5Qrcode: class Html5Qrcode {
    constructor() { this.isScanning = true; }
    start(...args) { scannerStartMock(...args); return Promise.resolve(); }
    stop() { scannerStopMock(); return Promise.resolve(); }
    clear() { scannerClearMock(); }
  },
}));

function renderScanPage() {
  localStorage.setItem('campuscheck.token', 'student-jwt');
  localStorage.setItem('campuscheck.user', JSON.stringify({ name: 'Test Student', role: 'student' }));
  return render(
    <MemoryRouter initialEntries={['/scan?eventId=event-1']}>
      <AuthProvider>
        <Routes><Route path="/scan" element={<ScanPage />} /></Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe('Scan page', () => {
  beforeEach(() => {
    localStorage.clear();
    apiRequestMock.mockReset();
    scannerStartMock.mockReset();
    scannerStopMock.mockReset().mockResolvedValue(undefined);
    scannerClearMock.mockReset();
  });

  it('opens the mocked camera, confirms a decoded token, and shows success', async () => {
    const user = userEvent.setup();
    apiRequestMock.mockResolvedValueOnce({ status: 'checked_in', headcount: 1 });
    renderScanPage();

    expect(screen.getByRole('heading', { name: 'Scan in. Be there.' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Open camera' }));
    await waitFor(() => expect(scannerStartMock).toHaveBeenCalledOnce());
    const decoded = scannerStartMock.mock.calls[0][2];
    act(() => decoded('event-1.90000000.signature'));

    await user.click(await screen.findByRole('button', { name: 'Confirm check-in' }));
    expect(await screen.findByRole('heading', { name: 'You’re checked in!' })).toBeInTheDocument();
    expect(apiRequestMock).toHaveBeenCalledWith('/checkin', {
      method: 'POST', token: 'student-jwt', body: { token: 'event-1.90000000.signature' },
    });
  });
});
