import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext.jsx';
import StudentHomePage from './StudentHomePage.jsx';

const { apiRequestMock } = vi.hoisted(() => ({ apiRequestMock: vi.fn() }));
vi.mock('../api/client.js', () => ({ apiRequest: apiRequestMock }));

function renderStudentHome() {
  localStorage.setItem('campuscheck.token', 'student-jwt');
  localStorage.setItem('campuscheck.user', JSON.stringify({ name: 'Test Student', role: 'student' }));
  return render(
    <MemoryRouter initialEntries={['/student']}>
      <AuthProvider>
        <Routes><Route path="/student" element={<StudentHomePage />} /></Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe('Student home page', () => {
  beforeEach(() => {
    localStorage.clear();
    apiRequestMock.mockReset();
  });

  it('shows events and registers a student', async () => {
    const user = userEvent.setup();
    apiRequestMock.mockResolvedValueOnce([{
      id: 'event-1', name: 'Campus Night', description: 'Music and food',
      venue: 'Hall 1', starts_at: '2027-01-10T10:00:00Z', capacity: 30, status: 'LIVE',
    }]).mockResolvedValueOnce({ status: 'registered' });

    renderStudentHome();
    expect(await screen.findByRole('heading', { name: 'Campus Night' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Register' }));

    expect(await screen.findByText(/You’re on the list/)).toBeInTheDocument();
    expect(apiRequestMock).toHaveBeenLastCalledWith('/events/event-1/register', {
      method: 'POST', token: 'student-jwt',
    });
  });
});
