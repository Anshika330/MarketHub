import { useEffect, useRef, useState } from 'react';
import { NavLink } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useCart } from '../../context/CartContext';

const maxProfileImageSize = 5 * 1024 * 1024;
const allowedProfileImageTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);

function Navbar() {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const [isUploadingProfilePicture, setIsUploadingProfilePicture] = useState(false);
  const [isRemovingProfilePicture, setIsRemovingProfilePicture] = useState(false);
  const [profilePictureError, setProfilePictureError] = useState('');
  const [profilePictureMessage, setProfilePictureMessage] = useState('');
  const profileMenuRef = useRef(null);
  const profilePictureButtonRef = useRef(null);
  const profilePictureInputRef = useRef(null);
  const { itemCount } = useCart();
  const { currentUser, logout, updateProfilePicture, removeProfilePicture } = useAuth();

  const closeMenu = () => setIsMenuOpen(false);
  useEffect(() => {
    if (!isProfileMenuOpen) {
      return undefined;
    }

    const handlePointerDown = (event) => {
      if (!profileMenuRef.current?.contains(event.target)) {
        setIsProfileMenuOpen(false);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setIsProfileMenuOpen(false);
        profilePictureButtonRef.current?.focus();
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isProfileMenuOpen]);

  const handleProfilePictureChange = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) {
      return;
    }

    setProfilePictureError('');
    setProfilePictureMessage('');
    if (!allowedProfileImageTypes.has(file.type)) {
      setProfilePictureError('Choose a JPEG, PNG, or WebP image.');
      return;
    }
    if (file.size > maxProfileImageSize) {
      setProfilePictureError('Profile pictures must be 5 MB or smaller.');
      return;
    }

    setIsUploadingProfilePicture(true);
    try {
      const updatedUser = await updateProfilePicture(file);
      if (updatedUser) {
        setProfilePictureMessage('Profile picture updated.');
      }
    } catch (error) {
      setProfilePictureError(
        error instanceof Error ? error.message : 'Unable to update the profile picture.',
      );
    } finally {
      setIsUploadingProfilePicture(false);
    }
  };

  const handleProfilePictureRemoval = async () => {
    setProfilePictureError('');
    setProfilePictureMessage('');
    setIsRemovingProfilePicture(true);
    try {
      const updatedUser = await removeProfilePicture();
      if (updatedUser) {
        setProfilePictureMessage('Profile picture removed.');
      }
    } catch (error) {
      setProfilePictureError(
        error instanceof Error ? error.message : 'Unable to remove the profile picture.',
      );
    } finally {
      setIsRemovingProfilePicture(false);
    }
  };

  const navigationLinks = [
    { label: 'Home', to: '/' },
    { label: 'Shop', to: '/shop' },
    ...(!currentUser || currentUser.role === 'Customer'
      ? [{ label: 'Cart', to: '/cart' }]
      : []),
    currentUser
      ? currentUser.role === 'Admin'
        ? { label: 'Admin', to: '/admin/dashboard' }
        : {
          label: currentUser.role === 'Vendor' ? 'Dashboard' : 'My Orders',
          to: currentUser.role === 'Vendor' ? '/vendor/dashboard' : '/orders',
          }
      : { label: 'Login', to: '/login' },
  ];

  return (
    <header className="site-header">
      <nav className="navbar container" aria-label="Main navigation">
        <NavLink className="brand" to="/" onClick={closeMenu}>
          Market<span>Hub</span>
        </NavLink>

        <button
          className="menu-toggle"
          type="button"
          aria-expanded={isMenuOpen}
          aria-controls="primary-navigation"
          onClick={() => setIsMenuOpen((isOpen) => !isOpen)}
        >
          <span className="sr-only">Toggle navigation menu</span>
          <span />
          <span />
          <span />
        </button>

        <div
          id="primary-navigation"
          className={`nav-links${isMenuOpen ? ' nav-links--open' : ''}`}
        >
          {navigationLinks.map((link) => (
            <NavLink
              key={link.to}
              className={({ isActive }) =>
                `nav-link${isActive ? ' nav-link--active' : ''}`
              }
              to={link.to}
              end={link.to === '/'}
              onClick={closeMenu}
            >
              {link.label}
              {link.to === '/cart' && itemCount > 0 && (
                <span className="cart-count" aria-label={`${itemCount} items in cart`}>
                  {itemCount}
                </span>
              )}
            </NavLink>
          ))}
          {!currentUser ? (
            <NavLink
              className={({ isActive }) =>
                `nav-link nav-link--signup${isActive ? ' nav-link--active' : ''}`
              }
              to="/signup"
              onClick={closeMenu}
            >
              Sign up
            </NavLink>
          ) : (
            <div className="account-menu">
              <div className="account-profile">
                <div className="account-avatar-control" ref={profileMenuRef}>
                  <button
                    ref={profilePictureButtonRef}
                    className="account-avatar"
                    type="button"
                    aria-label={`${currentUser.name}'s profile picture options`}
                    aria-expanded={isProfileMenuOpen}
                    aria-controls={isProfileMenuOpen ? 'profile-picture-menu' : undefined}
                    onClick={() => setIsProfileMenuOpen((isOpen) => !isOpen)}
                  >
                    {currentUser.avatarUrl ? (
                      <img src={currentUser.avatarUrl} alt="" />
                    ) : (
                      <svg viewBox="0 0 40 40" aria-hidden="true" focusable="false">
                        <circle cx="20" cy="14" r="7" />
                        <path d="M7 36c.7-7.5 5.8-12 13-12s12.3 4.5 13 12" />
                      </svg>
                    )}
                  </button>
                  {isProfileMenuOpen && (
                    <div
                      id="profile-picture-menu"
                      className="account-avatar-dropdown"
                      role="group"
                      aria-label="Profile picture options"
                    >
                      <button
                        className="account-avatar-action"
                        type="button"
                        onClick={() => {
                          setProfilePictureError('');
                          setProfilePictureMessage('');
                          profilePictureInputRef.current?.click();
                        }}
                        disabled={isUploadingProfilePicture || isRemovingProfilePicture}
                      >
                        {isUploadingProfilePicture ? 'Uploading...' : 'Change Picture'}
                      </button>
                      <button
                        className="account-avatar-action account-avatar-action--remove"
                        type="button"
                        onClick={handleProfilePictureRemoval}
                        disabled={
                          !currentUser.avatarUrl ||
                          isUploadingProfilePicture ||
                          isRemovingProfilePicture
                        }
                      >
                        {isRemovingProfilePicture ? 'Removing...' : 'Remove Picture'}
                      </button>
                      <input
                        ref={profilePictureInputRef}
                        className="account-avatar-file-input"
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        aria-label="Upload profile picture"
                        aria-describedby="profile-picture-guidance"
                        onChange={handleProfilePictureChange}
                        disabled={isUploadingProfilePicture || isRemovingProfilePicture}
                      />
                      <small id="profile-picture-guidance" className="account-avatar-guidance">
                        JPEG, PNG or WebP · Max 5 MB
                      </small>
                      {profilePictureError && (
                        <small className="account-avatar-error" role="alert">
                          {profilePictureError}
                        </small>
                      )}
                      {profilePictureMessage && (
                        <small className="account-avatar-success" role="status">
                          {profilePictureMessage}
                        </small>
                      )}
                    </div>
                  )}
                </div>
                <div className="account-profile-details">
                  <span className="account-summary">
                    <strong>{currentUser.name}</strong>
                    <small>{currentUser.role}</small>
                  </span>
                </div>
              </div>
              <button
                className="logout-button"
                type="button"
                onClick={() => {
                  logout();
                  closeMenu();
                }}
              >
                Log out
              </button>
            </div>
          )}
        </div>
      </nav>
    </header>
  );
}

export default Navbar;
