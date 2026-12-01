import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  fetchMe,
  fetchUsers,
  login as loginRequest,
  removeProfileImage as removeProfileImageRequest,
  signup as signupRequest,
  TOKEN_KEY,
  updateUserStatus,
  uploadProfileImage as uploadProfileImageRequest,
} from '../services/authApi';

const SESSION_STORAGE_KEY = 'markethub-demo-session';
const AuthContext = createContext(null);

function readSession() {
  try {
    return JSON.parse(localStorage.getItem(SESSION_STORAGE_KEY)) || null;
  } catch {
    return null;
  }
}

function AuthProvider({ children }) {
  const [currentUser, setCurrentUser] = useState(readSession);
  const refreshSession = useCallback(async (signal) => {
    try {
      const user = await fetchMe(signal ? { signal } : undefined);
      if (signal?.aborted) {
        return null;
      }
      setCurrentUser(user);
      localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(user));
      return user;
    } catch {
      if (signal?.aborted) {
        return null;
      }
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(SESSION_STORAGE_KEY);
      setCurrentUser(null);
      return null;
    }
  }, []);

  useEffect(() => {
    if (localStorage.getItem(TOKEN_KEY)) {
      const controller = new AbortController();
      refreshSession(controller.signal);
      return () => controller.abort();
    }
  }, [refreshSession]);

  const signup = async ({ name, email, password, role }) => {
    try {
      await signupRequest({ name, email, password, role });
      return { success: true };
    } catch (error) {
      return { success: false, error: error.message };
    }
  };

  const login = async (email, password) => {
    try {
      const { user, token } = await loginRequest({ email, password });
      localStorage.setItem(TOKEN_KEY, token);
      localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(user));
      setCurrentUser(user);
      return { success: true, user };
    } catch (error) {
      return { success: false, error: error.message };
    }
  };

  const getUsers = async (signal) => {
    return fetchUsers(signal ? { signal } : undefined);
  };

  const getUserById = (userId) => (currentUser?.id === userId ? currentUser : null);

  const updateVendorStatus = async (userId, status) => {
    try {
      const updated = await updateUserStatus(userId, status);
      if (currentUser?.id === userId) {
        setCurrentUser(updated);
        localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(updated));
      }
      return true;
    } catch {
      return false;
    }
  };

  const updateProfilePicture = async (file) => {
    const requestToken = localStorage.getItem(TOKEN_KEY);
    const updatedUser = await uploadProfileImageRequest(file);
    if (!requestToken || localStorage.getItem(TOKEN_KEY) !== requestToken) {
      return null;
    }

    setCurrentUser(updatedUser);
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(updatedUser));
    return updatedUser;
  };

  const removeProfilePicture = async () => {
    const requestToken = localStorage.getItem(TOKEN_KEY);
    const updatedUser = await removeProfileImageRequest();
    if (!requestToken || localStorage.getItem(TOKEN_KEY) !== requestToken) {
      return null;
    }

    setCurrentUser(updatedUser);
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(updatedUser));
    return updatedUser;
  };

  const logout = () => {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(SESSION_STORAGE_KEY);
    setCurrentUser(null);
  };

  return (
    <AuthContext.Provider value={{
      currentUser,
      login,
      signup,
      logout,
      getUsers,
      getUserById,
      updateVendorStatus,
      updateProfilePicture,
      removeProfilePicture,
      refreshSession,
    }}>
      {children}
    </AuthContext.Provider>
  );
}

function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within an AuthProvider');
  return context;
}

export { AuthProvider, useAuth };
