import AccountPage from './AccountPage'
import { useState, useRef, useEffect } from 'react'
import { supabase } from './supabase'
import './App.css'

const API_URL = 'http://localhost:5000'

const menuItems = [
  { id: 'dashboard', icon: '🏠', label: 'Dashboard', roles: ['student'] },
  { id: 'reading', icon: '📖', label: 'Study Practice', roles: ['student'] },
  { id: 'questions', icon: '💡', label: 'My Questions', roles: ['student', 'parent'] },
  { id: 'parent', icon: '👨‍👩‍👧', label: 'Parent Dashboard', roles: ['parent'] },
  { id: 'account', icon: '👤', label: 'My Account', roles: ['student', 'parent'] },
  { id: 'teacher', icon: '👩‍🏫', label: 'Teacher Dashboard', roles: [] },
]

const authInputStyle = {
  width: '100%',
  padding: '12px 13px',
  border: '1px solid #e8e2f3',
  borderRadius: '10px',
  fontSize: '13px',
  outline: 'none',
  boxSizing: 'border-box',
  background: '#fff',
  color: '#39265f',
}

const authLabelStyle = {
  display: 'block',
  fontSize: '11px',
  fontWeight: 800,
  color: '#625477',
  marginBottom: '6px',
}

function App() {
  const [session, setSession] = useState(null)
  const [profile, setProfile] = useState(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [activePage, setActivePage] = useState('dashboard')
  const [language, setLanguage] = useState('Bhojpuri')
  const [showLanguages, setShowLanguages] = useState(false)

  // Notifications
  const [notifications, setNotifications] = useState([])
  const [showNotifications, setShowNotifications] = useState(false)
  const [notificationsLoading, setNotificationsLoading] = useState(false)

  const unreadCount = notifications.filter((n) => !n.is_read).length

  const loadProfile = async (user) => {
    if (!user) {
      setProfile(null)
      return
    }

    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', user.id)
        .maybeSingle()

      if (error) throw error

      if (data) {
        setProfile(data)
        return
      }

      const metadata = user.user_metadata || {}

      const newProfile = {
        id: user.id,
        full_name: metadata.full_name || user.email?.split('@')[0] || 'Learner',
        role: metadata.role === 'parent' ? 'parent' : 'student',
        class_name: metadata.class_name || null,
        school_name: metadata.school_name || null,
        mobile_number: metadata.mobile_number || null,
      }

      const { data: createdProfile, error: insertError } = await supabase
        .from('profiles')
        .upsert(newProfile)
        .select()
        .single()

      if (insertError) throw insertError

      setProfile(createdProfile)
    } catch (error) {
      console.error('Profile loading error:', error.message)
      setProfile(null)
    }
  }

  useEffect(() => {
    let mounted = true

    const initializeAuth = async () => {
      const { data, error } = await supabase.auth.getSession()

      if (error) console.error('Session error:', error.message)

      if (mounted) {
        setSession(data?.session || null)

        if (data?.session?.user) {
          await loadProfile(data.session.user)
        }

        if (mounted) setAuthLoading(false)
      }
    }

    initializeAuth()

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, newSession) => {
      if (!mounted) return

      setSession(newSession)

      if (event === 'SIGNED_OUT' || !newSession) {
        setProfile(null)
        setNotifications([])
        setShowNotifications(false)
        setActivePage('dashboard')
        setAuthLoading(false)
        return
      }

      if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
        setTimeout(() => {
          if (mounted && newSession.user) {
            loadProfile(newSession.user).finally(() => {
              if (mounted) setAuthLoading(false)
            })
          }
        }, 0)
      }
    })

    return () => {
      mounted = false
      subscription.unsubscribe()
    }
  }, [])

  useEffect(() => {
    if (!profile) return
    setActivePage(profile.role === 'parent' ? 'parent' : 'dashboard')
  }, [profile?.id])

  // Fetch notifications + Supabase Realtime subscription
  useEffect(() => {
    if (!profile?.id) {
      setNotifications([])
      return
    }

    let active = true

    const loadNotifications = async () => {
      setNotificationsLoading(true)

      const { data, error } = await supabase
        .from('notifications')
        .select('*')
        .eq('user_id', profile.id)
        .order('created_at', { ascending: false })
        .limit(50)

      if (error) {
        console.error('Notifications load error:', error.message)
      } else if (active) {
        setNotifications(data || [])
      }

      if (active) setNotificationsLoading(false)
    }

    loadNotifications()

    const channel = supabase
      .channel(`notifications-${profile.id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${profile.id}`,
        },
        (payload) => {
          if (!active) return

          setNotifications((current) => {
            if (current.some((n) => n.id === payload.new.id)) {
              return current
            }

            return [payload.new, ...current]
          })
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${profile.id}`,
        },
        (payload) => {
          if (!active) return

          setNotifications((current) =>
            current.map((n) =>
              n.id === payload.new.id ? payload.new : n
            )
          )
        }
      )
      .subscribe((status) => {
        console.log('Notification realtime status:', status)
      })

    return () => {
      active = false
      supabase.removeChannel(channel)
    }
  }, [profile?.id])

  const handleLogout = async () => {
    const { error } = await supabase.auth.signOut()
    if (error) alert('Logout nahi ho saka: ' + error.message)
  }

  const handleProfileUpdated = (updatedProfile) => {
    setProfile((current) => ({ ...current, ...updatedProfile }))
  }

  // Mark a single notification as read
  const markNotificationRead = async (notification) => {
    if (notification.is_read) {
      if (notification.link) {
        const allowedPages = [
          'dashboard',
          'reading',
          'questions',
          'parent',
          'account',
        ]

        if (allowedPages.includes(notification.link)) {
          setActivePage(notification.link)
          setShowNotifications(false)
        }
      }
      return
    }

    const { error } = await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('id', notification.id)
      .eq('user_id', profile.id)

    if (error) {
      console.error('Mark read error:', error.message)
      alert('Notification read mark nahi ho saka.')
      return
    }

    setNotifications((current) =>
      current.map((n) =>
        n.id === notification.id ? { ...n, is_read: true } : n
      )
    )

    if (notification.link) {
      const allowedPages = [
        'dashboard',
        'reading',
        'questions',
        'parent',
        'account',
      ]

      if (allowedPages.includes(notification.link)) {
        setActivePage(notification.link)
        setShowNotifications(false)
      }
    }
  }

  // Mark all notifications as read
  const markAllNotificationsRead = async () => {
    if (unreadCount === 0) return

    const { error } = await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('user_id', profile.id)
      .eq('is_read', false)

    if (error) {
      console.error('Mark all read error:', error.message)
      alert('Notifications read mark nahi ho paaye.')
      return
    }

    setNotifications((current) =>
      current.map((n) => ({ ...n, is_read: true }))
    )
  }

  if (authLoading) {
    return (
      <div style={authPageStyle}>
        <div style={authCardStyle}>
          <div style={{ fontSize: 42 }}>📚</div>
          <h2 style={{ color: '#4c269d' }}>Padhna Saathi</h2>
          <p style={{ color: '#9289a7', fontSize: 13 }}>
            Account check ho raha hai...
          </p>
        </div>
      </div>
    )
  }

  if (!session) return <AuthPage />

  if (!profile) {
    return (
      <div style={authPageStyle}>
        <div style={authCardStyle}>
          <div style={{ fontSize: 35 }}>⚠️</div>
          <h2 style={{ color: '#4c269d' }}>Profile load nahi hui</h2>
          <p style={{ color: '#9289a7', fontSize: 13, lineHeight: 1.6 }}>
            Supabase profile access mein dikkat aa rahi hai.
            Internet aur database policies check karo.
          </p>
          <button className="primary-button" onClick={handleLogout}>
            Logout karke dobara try karo
          </button>
        </div>
      </div>
    )
  }

  const visibleMenu = menuItems.filter((item) =>
    item.roles.includes(profile.role)
  )

  const currentPage = visibleMenu.find((item) => item.id === activePage)
  const displayName = profile.full_name || 'Learner'
  const firstName = displayName.split(' ')[0]
  const isParent = profile.role === 'parent'

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-icon">📚</div>
          <div>
            <h1>Padhna Saathi</h1>
            <p>Boli se Seekho, Gaon se Udaan</p>
          </div>
        </div>

        <button
          type="button"
          className="profile-card"
          onClick={() => setActivePage('account')}
          style={{
            width: '100%',
            textAlign: 'left',
            cursor: 'pointer',
            font: 'inherit',
            color: 'inherit',
          }}
          title="My Account kholo"
        >
          <div className="profile-avatar" style={{ overflow: 'hidden' }}>
            {profile.avatar_url ? (
              <img
                src={profile.avatar_url}
                alt="Profile"
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'cover',
                  borderRadius: '50%',
                }}
              />
            ) : isParent ? '👨‍👩‍👧' : '👧'}
          </div>

          <div className="profile-info">
            <strong>Namaste, {firstName}!</strong>
            <span>
              {isParent
                ? 'Parent Account'
                : `${profile.class_name || 'Student'} · Learner`}
            </span>
          </div>
          <span className="profile-star">⭐</span>
        </button>

        <p className="menu-heading">MENU</p>

        <nav className="sidebar-nav">
          {visibleMenu.map((item) => (
            <button
              key={item.id}
              className={`nav-item ${activePage === item.id ? 'active' : ''}`}
              onClick={() => setActivePage(item.id)}
            >
              <span className="nav-icon">{item.icon}</span>
              <span>{item.label}</span>
              {activePage === item.id && <span className="nav-arrow">›</span>}
            </button>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="offline-badge">
            <span className="online-dot" />
            Offline learning ready
          </div>

          <div className="sidebar-help">
            <span className="help-emoji">🌱</span>
            <strong>Har din kuch naya seekho!</strong>
            <p>Chhoti practice, badi progress.</p>
          </div>

          <div className="sidebar-footer">Padhna Saathi v1.0</div>

          <button
            onClick={handleLogout}
            style={{
              width: '100%',
              marginTop: 12,
              padding: 10,
              border: '1px solid #f0dede',
              borderRadius: 9,
              background: '#fff7f7',
              color: '#bd5555',
              fontSize: 11,
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            ↪ Logout
          </button>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="breadcrumb">
            <span>Home</span>
            <span className="crumb-divider">/</span>
            <strong>{currentPage?.label || 'Dashboard'}</strong>
          </div>

          <div className="topbar-actions">
            <div className="language-wrapper">
              <button
                className="language-button"
                onClick={() => setShowLanguages(!showLanguages)}
              >
                🌐 {language} <span>⌄</span>
              </button>

              {showLanguages && (
                <div className="language-menu">
                  {['Hindi', 'Bhojpuri', 'Maithili', 'Magahi', 'English'].map(
                    (lang) => (
                      <button
                        key={lang}
                        onClick={() => {
                          setLanguage(lang)
                          setShowLanguages(false)
                        }}
                      >
                        {lang === language ? '✓ ' : ''}
                        {lang}
                      </button>
                    )
                  )}
                </div>
              )}
            </div>

            {/* Notification Bell + Dropdown */}
            <div style={{ position: 'relative' }}>
              <button
                className="notification-button"
                aria-label="Notifications"
                title="Notifications"
                onClick={() => setShowNotifications((prev) => !prev)}
                style={{ position: 'relative' }}
              >
                🔔

                {unreadCount > 0 && (
                  <span
                    style={{
                      position: 'absolute',
                      top: -5,
                      right: -5,
                      minWidth: 17,
                      height: 17,
                      borderRadius: 20,
                      background: '#ef4444',
                      color: '#fff',
                      fontSize: 10,
                      fontWeight: 900,
                      display: 'flex',
                      justifyContent: 'center',
                      alignItems: 'center',
                      padding: '0 4px',
                      boxSizing: 'border-box',
                    }}
                  >
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                )}
              </button>

              {showNotifications && (
                <NotificationPanel
                  notifications={notifications}
                  loading={notificationsLoading}
                  onMarkRead={markNotificationRead}
                  onMarkAllRead={markAllNotificationsRead}
                  onClose={() => setShowNotifications(false)}
                />
              )}
            </div>

            <button
              className="top-avatar"
              aria-label="My Account"
              title="My Account kholo"
              onClick={() => setActivePage('account')}
              style={{ overflow: 'hidden', padding: 0, cursor: 'pointer' }}
            >
              {profile.avatar_url ? (
                <img
                  src={profile.avatar_url}
                  alt="Profile"
                  style={{
                    width: '100%',
                    height: '100%',
                    objectFit: 'cover',
                    borderRadius: '50%',
                  }}
                />
              ) : isParent ? '👨' : '👧'}
            </button>
          </div>
        </header>

        {activePage === 'dashboard' && (
          <Dashboard
            onNavigate={setActivePage}
            language={language}
            profile={profile}
          />
        )}

        {activePage === 'reading' && (
          <ReadingPage language={language} profile={profile} />
        )}

        {activePage === 'questions' && <QuestionsPage language={language} />}

        {activePage === 'parent' && <ParentPage profile={profile} />}

        {activePage === 'account' && (
          <AccountPage
            profile={{ ...profile, email: session.user.email }}
            onProfileUpdated={handleProfileUpdated}
          />
        )}
      </main>
    </div>
  )
}

// ======================================================
// NOTIFICATION PANEL
// ======================================================

function NotificationPanel({
  notifications,
  loading,
  onMarkRead,
  onMarkAllRead,
  onClose,
}) {
  const unread = notifications.filter((n) => !n.is_read).length

  const getIcon = (type) => {
    switch (type) {
      case 'success':
        return '🎉'
      case 'warning':
        return '⚠️'
      case 'question':
        return '💡'
      case 'learning':
        return '📚'
      case 'achievement':
        return '🏆'
      default:
        return '🔔'
    }
  }

  const formatTime = (date) => {
    if (!date) return ''

    const diff = Date.now() - new Date(date).getTime()
    const minutes = Math.floor(diff / 60000)

    if (minutes < 1) return 'Abhi'
    if (minutes < 60) return `${minutes} min pehle`

    const hours = Math.floor(minutes / 60)
    if (hours < 24) return `${hours} ghante pehle`

    const days = Math.floor(hours / 24)
    if (days < 7) return `${days} din pehle`

    return new Date(date).toLocaleDateString('en-IN')
  }

  return (
    <div
      style={{
        position: 'absolute',
        right: 0,
        top: 'calc(100% + 12px)',
        width: 350,
        maxWidth: 'calc(100vw - 24px)',
        maxHeight: 440,
        overflowY: 'auto',
        background: '#fff',
        border: '1px solid #eee7f7',
        borderRadius: 16,
        boxShadow: '0 12px 40px rgba(42, 22, 75, 0.16)',
        zIndex: 9999,
        color: '#39265f',
      }}
    >
      <div
        style={{
          padding: '16px 18px',
          borderBottom: '1px solid #f0ebf7',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
        }}
      >
        <div>
          <strong style={{ fontSize: 15 }}>🔔 Notifications</strong>
          <div style={{ fontSize: 11, color: '#8c809f', marginTop: 4 }}>
            {unread > 0 ? `${unread} unread` : 'Sab padh liya!'}
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          {unread > 0 && (
            <button
              onClick={onMarkAllRead}
              style={{
                border: 'none',
                background: '#f2edff',
                color: '#6843b5',
                borderRadius: 8,
                padding: '7px 9px',
                fontSize: 10,
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              Sab read
            </button>
          )}

          <button
            onClick={onClose}
            aria-label="Close notifications"
            style={{
              border: 'none',
              background: 'transparent',
              fontSize: 20,
              cursor: 'pointer',
              color: '#8b7d9e',
            }}
          >
            ×
          </button>
        </div>
      </div>

      {loading ? (
        <div style={{ padding: 30, textAlign: 'center', color: '#88799f' }}>
          Notifications load ho rahi hain…
        </div>
      ) : notifications.length === 0 ? (
        <div style={{ padding: 30, textAlign: 'center' }}>
          <div style={{ fontSize: 35 }}>🌷</div>
          <strong style={{ fontSize: 13 }}>Abhi koi notification nahi</strong>
          <p style={{ color: '#9489a6', fontSize: 11 }}>
            Naye updates yahan dikhai denge.
          </p>
        </div>
      ) : (
        notifications.map((notification) => (
          <button
            key={notification.id}
            onClick={() => onMarkRead(notification)}
            style={{
              width: '100%',
              display: 'flex',
              textAlign: 'left',
              gap: 12,
              padding: '14px 16px',
              border: 'none',
              borderBottom: '1px solid #f3eff8',
              background: notification.is_read ? '#fff' : '#f8f5ff',
              cursor: 'pointer',
              color: '#39265f',
            }}
          >
            <span
              style={{
                width: 36,
                height: 36,
                borderRadius: 12,
                background: '#eee7ff',
                display: 'grid',
                placeItems: 'center',
                flexShrink: 0,
                fontSize: 18,
              }}
            >
              {getIcon(notification.type)}
            </span>

            <span style={{ flex: 1, minWidth: 0 }}>
              <span
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  gap: 8,
                }}
              >
                <strong style={{ fontSize: 12 }}>
                  {notification.title}
                </strong>

                {!notification.is_read && (
                  <span
                    style={{
                      width: 8,
                      height: 8,
                      background: '#8b5cf6',
                      borderRadius: '50%',
                      flexShrink: 0,
                      marginTop: 4,
                    }}
                  />
                )}
              </span>

              <span
                style={{
                  display: 'block',
                  fontSize: 11,
                  lineHeight: 1.6,
                  color: '#766987',
                  marginTop: 4,
                  overflowWrap: 'anywhere',
                }}
              >
                {notification.message}
              </span>

              <span
                style={{
                  display: 'block',
                  fontSize: 10,
                  color: '#a69ab5',
                  marginTop: 6,
                }}
              >
                {formatTime(notification.created_at)}
              </span>
            </span>
          </button>
        ))
      )}

      <div
        style={{
          padding: 11,
          textAlign: 'center',
          color: '#a195b1',
          fontSize: 10,
        }}
      >
        Padhna Saathi · Updates
      </div>
    </div>
  )
}

// ======================================================
// AUTHENTICATION
// ======================================================

function AuthPage() {
  const [mode, setMode] = useState('login')
  const [role, setRole] = useState('student')
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [className, setClassName] = useState('')
  const [schoolName, setSchoolName] = useState('')
  const [mobileNumber, setMobileNumber] = useState('')
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')
  const [messageType, setMessageType] = useState('success')

  const showMessage = (text, type = 'success') => {
    setMessage(text)
    setMessageType(type)
  }

  const handleSignup = async (event) => {
    event.preventDefault()
    setMessage('')

    if (!fullName.trim()) {
      showMessage('Apna poora naam likho.', 'error')
      return
    }

    if (password.length < 6) {
      showMessage('Password kam se kam 6 characters ka hona chahiye.', 'error')
      return
    }

    if (role === 'student' && (!className.trim() || !schoolName.trim())) {
      showMessage('Class aur school ka naam bharna zaroori hai.', 'error')
      return
    }

    if (role === 'parent' && !mobileNumber.trim()) {
      showMessage('Mobile number bharna zaroori hai.', 'error')
      return
    }

    setLoading(true)

    try {
      const metadata = {
        full_name: fullName.trim(),
        role,
        class_name: role === 'student' ? className.trim() : null,
        school_name: role === 'student' ? schoolName.trim() : null,
        mobile_number: role === 'parent' ? mobileNumber.trim() : null,
      }

      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: { data: metadata },
      })

      if (error) throw error

      if (data.session && data.user) {
        const { error: profileError } = await supabase
          .from('profiles')
          .upsert({ id: data.user.id, ...metadata })

        if (profileError) throw profileError

        showMessage('Registration successful! Account khul raha hai.')
      } else {
        showMessage(
          'Registration ho gaya! Email verification link check karo. Verify karke login karo.'
        )
        setMode('login')
        setPassword('')
      }
    } catch (error) {
      console.error('Signup error:', error)
      showMessage(error.message || 'Registration nahi ho saka.', 'error')
    } finally {
      setLoading(false)
    }
  }

  const handleLogin = async (event) => {
    event.preventDefault()
    setMessage('')

    if (!email.trim() || !password) {
      showMessage('Email aur password dono bharo.', 'error')
      return
    }

    setLoading(true)

    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      })

      if (error) throw error
      showMessage('Login successful! Padhna Saathi khul raha hai.')
    } catch (error) {
      console.error('Login error:', error)
      showMessage(
        error.message === 'Invalid login credentials'
          ? 'Email ya password galat hai.'
          : error.message || 'Login nahi ho saka.',
        'error'
      )
    } finally {
      setLoading(false)
    }
  }

  const handleForgotPassword = async () => {
    if (!email.trim()) {
      showMessage('Pehle email address likho.', 'error')
      return
    }

    setLoading(true)

    try {
      const { error } = await supabase.auth.resetPasswordForEmail(
        email.trim(),
        { redirectTo: window.location.origin }
      )

      if (error) throw error
      showMessage('Password reset link tumhare email par bhej diya gaya hai.')
    } catch (error) {
      showMessage(error.message || 'Reset email nahi bheja ja saka.', 'error')
    } finally {
      setLoading(false)
    }
  }

  const switchMode = (nextMode) => {
    setMode(nextMode)
    setMessage('')
    setPassword('')
  }

  return (
    <div style={authPageStyle}>
      <div style={authCardStyle}>
        <div style={{ textAlign: 'center', marginBottom: 22 }}>
          <div
            style={{
              width: 62,
              height: 62,
              borderRadius: 19,
              background: '#efe8ff',
              display: 'grid',
              placeItems: 'center',
              fontSize: 32,
              margin: '0 auto 12px',
            }}
          >
            📚
          </div>
          <h1 style={{ color: '#4c269d', fontSize: 25, margin: 0, fontWeight: 900 }}>
            Padhna Saathi
          </h1>
          <p style={{ color: '#9289a7', fontSize: 11, marginTop: 6 }}>
            Boli se Seekho, Gaon se Udaan
          </p>
        </div>

        <div
          style={{
            display: 'flex',
            background: '#f5f1fc',
            padding: 4,
            borderRadius: 11,
            marginBottom: 20,
          }}
        >
          <button type="button" onClick={() => switchMode('login')} style={tabStyle(mode === 'login')}>
            Login
          </button>
          <button type="button" onClick={() => switchMode('signup')} style={tabStyle(mode === 'signup')}>
            Register
          </button>
        </div>

        <h2 style={{ color: '#39265f', fontSize: 19, margin: '0 0 5px' }}>
          {mode === 'login' ? 'Welcome back! 👋' : 'Naya account banayein 🌱'}
        </h2>
        <p style={{ color: '#9991a9', fontSize: 11, marginBottom: 18 }}>
          {mode === 'login'
            ? 'Apne account mein login karo.'
            : 'Student ya Parent ke roop mein register karo.'}
        </p>

        {mode === 'signup' && (
          <div style={{ marginBottom: 16 }}>
            <label style={authLabelStyle}>Account Type</label>
            <div style={{ display: 'flex', gap: 9 }}>
              <button type="button" onClick={() => setRole('student')} style={roleButtonStyle(role === 'student')}>
                👧 Student
              </button>
              <button type="button" onClick={() => setRole('parent')} style={roleButtonStyle(role === 'parent')}>
                👨‍👩‍👧 Parent
              </button>
            </div>
          </div>
        )}

        <form onSubmit={mode === 'login' ? handleLogin : handleSignup}>
          {mode === 'signup' && (
            <div style={{ marginBottom: 13 }}>
              <label style={authLabelStyle}>Full Name</label>
              <input
                style={authInputStyle}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Apna poora naam"
                autoComplete="name"
                required
              />
            </div>
          )}

          <div style={{ marginBottom: 13 }}>
            <label style={authLabelStyle}>Email Address</label>
            <input
              style={authInputStyle}
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="example@email.com"
              autoComplete="email"
              required
            />
          </div>

          <div style={{ marginBottom: 13 }}>
            <label style={authLabelStyle}>Password</label>
            <input
              style={authInputStyle}
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Kam se kam 6 characters"
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              minLength={6}
              required
            />
          </div>

          {mode === 'signup' && role === 'student' && (
            <>
              <div style={{ marginBottom: 13 }}>
                <label style={authLabelStyle}>Class</label>
                <input
                  style={authInputStyle}
                  value={className}
                  onChange={(e) => setClassName(e.target.value)}
                  placeholder="Jaise Class 3"
                  required
                />
              </div>
              <div style={{ marginBottom: 13 }}>
                <label style={authLabelStyle}>School Name</label>
                <input
                  style={authInputStyle}
                  value={schoolName}
                  onChange={(e) => setSchoolName(e.target.value)}
                  placeholder="Apne school ka naam"
                  required
                />
              </div>
            </>
          )}

          {mode === 'signup' && role === 'parent' && (
            <div style={{ marginBottom: 13 }}>
              <label style={authLabelStyle}>Mobile Number</label>
              <input
                style={authInputStyle}
                type="tel"
                value={mobileNumber}
                onChange={(e) => setMobileNumber(e.target.value)}
                placeholder="Mobile number"
                autoComplete="tel"
                required
              />
            </div>
          )}

          {mode === 'login' && (
            <div style={{ textAlign: 'right', marginBottom: 13 }}>
              <button
                type="button"
                onClick={handleForgotPassword}
                disabled={loading}
                style={{
                  border: 'none',
                  background: 'transparent',
                  color: '#7951c4',
                  fontSize: 10,
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                Forgot Password?
              </button>
            </div>
          )}

          {message && (
            <div
              style={{
                padding: 11,
                borderRadius: 9,
                marginBottom: 13,
                fontSize: 11,
                lineHeight: 1.6,
                background: messageType === 'error' ? '#fff0f0' : '#eff9f0',
                color: messageType === 'error' ? '#b94c4c' : '#438651',
                border: messageType === 'error'
                  ? '1px solid #f5dada'
                  : '1px solid #dcefe1',
              }}
            >
              {message}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="primary-button"
            style={{ width: '100%', padding: 13, fontSize: 12, opacity: loading ? 0.7 : 1 }}
          >
            {loading
              ? 'Please wait...'
              : mode === 'login'
                ? 'Login karo →'
                : 'Account banao →'}
          </button>
        </form>

        <p style={{ textAlign: 'center', color: '#aaa1b8', fontSize: 10, lineHeight: 1.6, marginTop: 18 }}>
          💜 Har bachcha seekh sakta hai.
          <br />
          Tumhara learning safar yahin se shuru hota hai.
        </p>
      </div>
    </div>
  )
}

const authPageStyle = {
  minHeight: '100vh',
  background: 'linear-gradient(135deg, #f7f4ff, #fff9f0)',
  display: 'flex',
  justifyContent: 'center',
  alignItems: 'center',
  padding: 20,
  boxSizing: 'border-box',
  fontFamily: "'Nunito', sans-serif",
}

const authCardStyle = {
  width: '100%',
  maxWidth: 420,
  background: '#fff',
  border: '1px solid #ece8f5',
  borderRadius: 20,
  padding: 28,
  boxShadow: '0 15px 45px #35205b12',
  boxSizing: 'border-box',
}

const tabStyle = (active) => ({
  flex: 1,
  border: 'none',
  borderRadius: 8,
  padding: 10,
  background: active ? '#fff' : 'transparent',
  color: active ? '#6036b9' : '#9289a7',
  fontWeight: 800,
  fontSize: 12,
  cursor: 'pointer',
  boxShadow: active ? '0 2px 8px #35205b10' : 'none',
})

const roleButtonStyle = (active) => ({
  flex: 1,
  border: active ? '1px solid #9b7bd5' : '1px solid #e8e2f3',
  borderRadius: 10,
  padding: '11px 7px',
  background: active ? '#f5f0ff' : '#fff',
  color: active ? '#6036b9' : '#817792',
  fontSize: 11,
  fontWeight: 800,
  cursor: 'pointer',
})

// ======================================================
// DASHBOARD
// ======================================================

function Dashboard({ onNavigate, language, profile }) {
  const firstName = profile?.full_name?.split(' ')[0] || 'Dost'

  return (
    <div className="page-content">
      <div className="welcome-row">
        <div>
          <p className="eyebrow">SAT SHRI AKAAL · NAMASTE 👋</p>
          <h2>Ka haal ba, {firstName}?</h2>
          <p className="welcome-subtitle">Aaj bhi kuch naya seekhne ke liye taiyaar ho?</p>
        </div>
        <div className="date-chip">📅 Aaj ka din · Learning Day</div>
      </div>

      <section className="hero-banner">
        <div className="hero-content">
          <span className="hero-tag">✨ Aaj ka learning mission</span>
          <h3>Seekho, bolo aur<br />aage badho!</h3>
          <p>Bas 10 minute ki practice se aaj ki learning complete karo.</p>
          <button className="hero-button" onClick={() => onNavigate('reading')}>
            Shuru Karein <span>→</span>
          </button>
        </div>
        <div className="hero-illustration">
          <div className="hero-sun">☀️</div>
          <div className="hero-book">📖</div>
          <div className="hero-child">👧🏽</div>
          <div className="hero-cloud cloud-one">☁️</div>
          <div className="hero-cloud cloud-two">☁️</div>
          <div className="hero-ground" />
        </div>
      </section>

      <section className="stats-grid">
        <StatCard icon="📚" label="Words learned" value="12" detail="Is hafte" color="lavender" />
        <StatCard icon="🔥" label="Learning streak" value="3 days" detail="Roz seekh rahe ho!" color="peach" />
        <StatCard icon="⭐" label="Total stars" value="24" detail="Bahut badhiya!" color="yellow" />
        <StatCard icon="⏱️" label="Learning time" value="45 min" detail="Is hafte" color="mint" />
      </section>

      <div className="dashboard-columns">
        <section className="panel progress-panel">
          <div className="panel-heading">
            <div>
              <h3>📈 Meri Progress</h3>
              <p>Iss hafte tumne kitna seekha</p>
            </div>
            <button className="small-link" onClick={() => onNavigate('reading')}>Practice karein →</button>
          </div>

          <div className="progress-summary">
            <div className="progress-ring">
              <div className="progress-ring-inner">
                <strong>75%</strong>
                <span>Complete</span>
              </div>
            </div>
            <div className="progress-details">
              <strong>Shabash, {firstName}! 🎉</strong>
              <p>Tum apne weekly goal ke bahut kareeb ho.</p>
              <div className="progress-bar"><span style={{ width: '75%' }} /></div>
              <small>3 of 4 learning days complete</small>
            </div>
          </div>

          <div className="week-days">
            {[
              ['M', '✓', true], ['T', '✓', true], ['W', '✓', true],
              ['T', '•', false], ['F', '•', false], ['S', '•', false],
              ['S', '•', false],
            ].map(([day, mark, done], i) => (
              <div className={`day-item ${done ? 'done' : ''}`} key={i}>
                <span>{day}</span><div>{mark}</div>
              </div>
            ))}
          </div>
        </section>

        <section className="panel mission-panel">
          <div className="panel-heading">
            <div><h3>🎯 Aaj ka Mission</h3><p>Ek chhota challenge tumhare liye</p></div>
            <span className="mission-badge">10 min</span>
          </div>
          <div className="mission-card">
            <div className="mission-icon">📗</div>
            <div className="mission-text">
              <strong>5 naye shabd padho</strong>
              <span>Hindi reading · Level 1</span>
            </div>
          </div>
          <div className="mission-card">
            <div className="mission-icon">💬</div>
            <div className="mission-text">
              <strong>Ek sawal poochho</strong>
              <span>Apni boli mein, bina dare</span>
            </div>
          </div>
          <button className="primary-button full-button" onClick={() => onNavigate('reading')}>
            Mission shuru karo →
          </button>
        </section>
      </div>

      <div className="dashboard-columns bottom-columns">
        <section className="panel village-panel">
          <div className="panel-heading">
            <div><h3>🌾 Gaon se Seekho</h3><p>Apni duniya se school ki padhai</p></div>
            <span className="soft-badge">Local examples</span>
          </div>
          <div className="village-example">
            <div className="village-example-image">🌾</div>
            <div>
              <span className="example-label">AAJ KA EXAMPLE</span>
              <strong>Roti ke tukde se Fractions</strong>
              <p>4 tukdon mein se 1 tukda = ¼</p>
            </div>
          </div>
          <button className="text-button" onClick={() => onNavigate('questions')}>Aur examples dekho →</button>
        </section>

        <section className="panel quick-panel">
          <div className="panel-heading">
            <div><h3>⚡ Jaldi se shuru karo</h3><p>Jo karna hai, bas tap karo</p></div>
          </div>
          <div className="quick-actions">
            <button onClick={() => onNavigate('reading')}><span className="quick-icon purple">📖</span><strong>Padhna</strong></button>
            <button onClick={() => onNavigate('questions')}><span className="quick-icon orange">💡</span><strong>Sawal</strong></button>
            <button onClick={() => onNavigate('parent')}><span className="quick-icon green">👨‍👩‍👧</span><strong>Parent</strong></button>
            <button onClick={() => onNavigate('questions')}><span className="quick-icon blue">🤖</span><strong>AI Saathi</strong></button>
          </div>
        </section>
      </div>

      <div className="dashboard-footer">
        <span>💜 Har bachcha seekh sakta hai.</span>
        <span>Language: {language}</span>
      </div>
    </div>
  )
}

function StatCard({ icon, label, value, detail, color }) {
  return (
    <div className={`stat-card ${color}`}>
      <div className="stat-top">
        <span className="stat-icon">{icon}</span>
        <span className="stat-label">{label}</span>
      </div>
      <strong className="stat-value">{value}</strong>
      <span className="stat-detail">{detail}</span>
    </div>
  )
}

// ======================================================
// READING PRACTICE
// ======================================================

function ReadingPage({ language, profile }) {
  const [subject, setSubject] = useState('Hindi')
  const [className, setClassName] = useState(profile?.class_name || 'Class 3')
  const [difficulty, setDifficulty] = useState('Easy')
  const [practiceLanguage, setPracticeLanguage] = useState(language || 'Bhojpuri')

  const [practice, setPractice] = useState(null)
  const [previousTexts, setPreviousTexts] = useState([])
  const [loading, setLoading] = useState(false)
  const [started, setStarted] = useState(false)
  const [transcript, setTranscript] = useState('')
  const [feedback, setFeedback] = useState(null)
  const [feedbackLoading, setFeedbackLoading] = useState(false)
  const [error, setError] = useState('')
  const [showQuestion, setShowQuestion] = useState(false)

  const recognitionRef = useRef(null)

  const generatePassage = async () => {
    setLoading(true)
    setError('')
    setTranscript('')
    setFeedback(null)
    setShowQuestion(false)
    setStarted(false)
    setPractice(null)

    recognitionRef.current?.stop()

    try {
      const response = await fetch(`${API_URL}/api/reading/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subject,
          className,
          difficulty,
          language: practiceLanguage,
          previousPassages: previousTexts,
        }),
      })

      let data
      try {
        data = await response.json()
      } catch {
        throw new Error('Server se sahi response nahi mila. Server check karo.')
      }

      if (!response.ok || !data.success) {
        throw new Error(data.error || 'Passage generate nahi hua.')
      }

      const generated = data.passage

      if (!generated || typeof generated !== 'object' || !generated.text) {
        throw new Error('AI ne passage sahi format mein nahi bheja. Dobara try karo.')
      }

      const normalizedPractice = {
        title: generated.title || 'Aaj ki Reading Practice',
        passage: generated.text,
        question: generated.question || '',
        subject: generated.subject || subject,
        className: generated.className || className,
        difficulty: generated.difficulty || difficulty,
        language: generated.language || practiceLanguage,
      }

      setPractice(normalizedPractice)
      setPreviousTexts((current) =>
        [...current, generated.text].slice(-8)
      )
    } catch (err) {
      console.error('Reading generation error:', err)
      setError(err.message || 'AI se passage nahi mil saka. Server check karo.')
    } finally {
      setLoading(false)
    }
  }

  const normalize = (text) =>
    String(text || '')
      .toLowerCase()
      .replace(/[।,!?;:'"“”‘’()[\]{}\-]/g, '')
      .replace(/\s+/g, ' ')
      .trim()

  const getSpeechLanguage = () => {
    if (subject === 'English') return 'en-IN'
    if (practiceLanguage === 'English') return 'en-IN'
    return 'hi-IN'
  }

  const handleMic = () => {
    if (started && recognitionRef.current) {
      recognitionRef.current.stop()
      return
    }

    if (!practice) return

    const SpeechRecognition =
      window.SpeechRecognition || window.webkitSpeechRecognition

    if (!SpeechRecognition) {
      setError('Voice reading abhi support nahi ho raha. Chrome browser mein try karo.')
      return
    }

    setError('')
    setFeedback(null)

    const recognition = new SpeechRecognition()
    recognitionRef.current = recognition
    recognition.lang = getSpeechLanguage()
    recognition.continuous = false
    recognition.interimResults = false

    recognition.onstart = () => {
      setStarted(true)
      setTranscript('')
    }

    recognition.onresult = (event) => {
      const spokenText = event.results[0][0].transcript
      setTranscript(spokenText)

      if (normalize(spokenText) === normalize(practice.passage)) {
        setFeedback('Bahut badhiya! Tumne passage bilkul sahi padha! 🌟 Isi tarah practice jaari rakho!')
      } else {
        getReadingFeedback(spokenText)
      }
    }

    recognition.onerror = (event) => {
      setStarted(false)

      if (event.error === 'not-allowed') {
        setError('Microphone access nahi mil raha. Browser mein mic permission Allow karo.')
      } else if (event.error === 'no-speech') {
        setError('Awaaz nahi mili. Mic dabakar phir bolo.')
      } else {
        setError('Mic mein dikkat hui. Dobara try karo.')
      }
    }

    recognition.onend = () => setStarted(false)

    try {
      recognition.start()
    } catch {
      setStarted(false)
      setError('Mic start nahi hua. Thodi der baad dobara try karo.')
    }
  }

  const getReadingFeedback = async (spokenText) => {
    setFeedbackLoading(true)
    setError('')

    try {
      const response = await fetch(`${API_URL}/api/reading/feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          passage: practice.passage,
          spokenText,
          subject,
          className,
          language: practiceLanguage,
        }),
      })

      let data
      try {
        data = await response.json()
      } catch {
        throw new Error('Feedback response sahi nahi mila.')
      }

      if (!response.ok || !data.success) {
        throw new Error(data.error || 'Reading feedback nahi mil saka.')
      }

      setFeedback(
        typeof data.feedback === 'string'
          ? data.feedback
          : JSON.stringify(data.feedback)
      )
    } catch (err) {
      setError(err.message || 'Reading feedback generate nahi hua.')
    } finally {
      setFeedbackLoading(false)
    }
  }

  const changeSetting = (setter, value) => {
    setter(value)
    setPractice(null)
    setTranscript('')
    setFeedback(null)
    setError('')
    setShowQuestion(false)
  }

  return (
    <div className="page-content subpage">
      <div className="page-title-block">
        <p className="eyebrow">READING PRACTICE</p>
        <h2>Chalo, padh ke dikhayein! 📖</h2>
        <p>Apna subject chuno aur nayi reading practice pao.</p>
      </div>

      <section className="panel" style={{ maxWidth: 900, margin: '0 auto 20px' }}>
        <h3 style={{ color: '#39265f', marginTop: 0 }}>⚙️ Practice set karo</h3>

        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit,minmax(170px,1fr))',
          gap: 14,
        }}>
          <div>
            <label style={authLabelStyle}>Subject</label>
            <select
              value={subject}
              onChange={(e) => changeSetting(setSubject, e.target.value)}
              style={selectorStyle}
            >
              {['Hindi', 'English', 'Mathematics', 'EVS', 'Science', 'Social Studies', 'General Knowledge'].map((item) => (
                <option key={item} value={item}>{item}</option>
              ))}
            </select>
          </div>

          <div>
            <label style={authLabelStyle}>Class</label>
            <select
              value={className}
              onChange={(e) => changeSetting(setClassName, e.target.value)}
              style={selectorStyle}
            >
              {Array.from({ length: 12 }, (_, i) => `Class ${i + 1}`).map((item) => (
                <option key={item} value={item}>{item}</option>
              ))}
            </select>
          </div>

          <div>
            <label style={authLabelStyle}>Difficulty</label>
            <select
              value={difficulty}
              onChange={(e) => changeSetting(setDifficulty, e.target.value)}
              style={selectorStyle}
            >
              {['Easy', 'Medium', 'Hard'].map((item) => (
                <option key={item} value={item}>{item}</option>
              ))}
            </select>
          </div>

          <div>
            <label style={authLabelStyle}>Practice Language</label>
            <select
              value={practiceLanguage}
              onChange={(e) => changeSetting(setPracticeLanguage, e.target.value)}
              style={selectorStyle}
            >
              {['Hindi', 'Bhojpuri', 'Maithili', 'Magahi', 'English'].map((item) => (
                <option key={item} value={item}>{item}</option>
              ))}
            </select>
          </div>
        </div>

        <button
          className="primary-button"
          onClick={generatePassage}
          disabled={loading}
          style={{ marginTop: 20, width: '100%', padding: 13 }}
        >
          {loading ? 'Naya passage taiyaar ho raha hai…' : '✨ Generate Practice'}
        </button>
      </section>

      <section className="panel reading-card" style={{ maxWidth: 900, margin: '0 auto' }}>
        {!practice && !loading && !error && (
          <div style={{ textAlign: 'center', padding: 25 }}>
            <div style={{ fontSize: 60 }}>📖</div>
            <h3 style={{ color: '#39265f' }}>Tumhari practice taiyaar hai?</h3>
            <p>Settings choose karke Generate Practice dabao.</p>
          </div>
        )}

        {loading && (
          <div style={{ textAlign: 'center', padding: 30 }}>
            <div style={{ fontSize: 44 }}>📚</div>
            <h3>Tumhara passage taiyaar ho raha hai…</h3>
            <p>Thoda intezaar karo.</p>
          </div>
        )}

        {error && (
          <div className="answer-card" style={{ border: '1px solid #f0b6b6' }}>
            <span>⚠️ Dikkat</span>
            <p>{error}</p>
            <button className="secondary-button" onClick={generatePassage}>Dobara try karo</button>
          </div>
        )}

        {practice && !loading && (
          <>
            <div style={{
              display: 'flex',
              gap: 8,
              flexWrap: 'wrap',
              marginBottom: 15,
            }}>
              <span className="soft-badge">{practice.subject}</span>
              <span className="soft-badge">{practice.className}</span>
              <span className="soft-badge">{practice.difficulty}</span>
              <span className="soft-badge">{practice.language}</span>
            </div>

            <h3 style={{ textAlign: 'center', color: '#39265f' }}>
              {practice.title}
            </h3>

            <div className="reading-prompt">
              <span>🔊</span><span>Zor se padho:</span>
            </div>

            <div className="reading-sentence" style={{ fontSize: 24, lineHeight: 1.8 }}>
              {practice.passage}
            </div>

            <p className="reading-instruction">
              Mic dabao aur passage ko saaf awaaz mein zor se padho.
            </p>

            <button
              className={`mic-button ${started ? 'recording' : ''}`}
              onClick={handleMic}
              disabled={feedbackLoading}
            >
              {started ? '⏹' : '🎙️'}
            </button>
            <strong>{started ? 'Sun raha hoon…' : 'Ab bolo'}</strong>

            {transcript && (
              <div className="answer-card">
                <span>🗣️ Tumne kya padha:</span>
                <p>{transcript}</p>
              </div>
            )}

            {feedbackLoading && (
              <div className="answer-card">
                <span>🌟 Reading Coach</span>
                <p>Tumhari reading check ho rahi hai…</p>
              </div>
            )}

            {feedback && (
              <div className="answer-card">
                <span>🌟 Reading Feedback</span>
                <p style={{ whiteSpace: 'pre-wrap' }}>{feedback}</p>
              </div>
            )}

            <button
              className="secondary-button"
              style={{ width: '100%', marginTop: 12 }}
              onClick={() => setShowQuestion(!showQuestion)}
            >
              {showQuestion ? 'Question chhupao' : '🧠 Passage ka question dekho'}
            </button>

            {showQuestion && practice.question && (
              <div className="answer-card">
                <span>🧠 Comprehension Question</span>
                <p><strong>{practice.question}</strong></p>
                <p>Is question ka jawab apne shabdon mein socho ya AI Saathi se poochho.</p>
                <button
                  className="text-button"
                  onClick={() => {
                    setShowQuestion(false)
                  }}
                >
                  Question samajh gaya
                </button>
              </div>
            )}

            <div className="reading-controls">
              <button
                className="secondary-button"
                onClick={generatePassage}
                disabled={loading || started || feedbackLoading}
              >
                🔄 Naya Passage
              </button>
              <button
                className="primary-button"
                onClick={generatePassage}
                disabled={loading || started || feedbackLoading}
              >
                Agli Practice →
              </button>
            </div>
          </>
        )}

        <div className="demo-note">
          💜 Roz thoda padhna seekhne mein tumhari madad karega. Practice karte raho!
        </div>
      </section>
    </div>
  )
}

const selectorStyle = {
  width: '100%',
  padding: '12px 13px',
  border: '1px solid #e8e2f3',
  borderRadius: 10,
  fontSize: 13,
  outline: 'none',
  boxSizing: 'border-box',
  background: '#fff',
  color: '#39265f',
}

// ======================================================
// MY QUESTIONS — AI CHAT
// ======================================================

function QuestionsPage({ language }) {
  const [question, setQuestion] = useState('')
  const [messages, setMessages] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [listening, setListening] = useState(false)
  const recognitionRef = useRef(null)

  const askQuestion = async (text = question) => {
    const trimmedQuestion = text.trim()
    if (!trimmedQuestion || loading) return

    setQuestion('')
    setError('')
    setLoading(true)

    const previousMessages = messages
    setMessages([...previousMessages, { role: 'user', text: trimmedQuestion }])

    const history = previousMessages
      .filter((msg) => msg.role === 'user' || msg.role === 'model')
      .map((msg) => ({ role: msg.role, content: msg.text }))

    try {
      const response = await fetch(`${API_URL}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: trimmedQuestion, history, language }),
      })

      const data = await response.json()

      if (!response.ok || !data.success) {
        throw new Error(data.error || 'AI response nahi mil saka.')
      }

      setMessages((current) => [...current, { role: 'model', text: data.answer }])
    } catch (err) {
      setError(err.message || 'AI Saathi se connection nahi ho pa raha.')
    } finally {
      setLoading(false)
    }
  }

  const handleMic = () => {
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop()
      return
    }

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition

    if (!SpeechRecognition) {
      setError('Voice input abhi support nahi ho raha. Chrome browser mein try karo.')
      return
    }

    const recognition = new SpeechRecognition()
    recognitionRef.current = recognition
    recognition.continuous = false
    recognition.interimResults = false
    recognition.lang = language === 'English' ? 'en-IN' : 'hi-IN'

    recognition.onstart = () => {
      setListening(true)
      setError('')
    }

    recognition.onresult = (event) => {
      setQuestion(event.results[0][0].transcript)
    }

    recognition.onerror = (event) => {
      setListening(false)
      if (event.error === 'not-allowed') setError('Microphone access nahi mil raha. Browser mein mic permission Allow karo.')
      else if (event.error === 'no-speech') setError('Awaaz nahi mili. Dobara bolo.')
      else setError('Voice input mein dikkat hui.')
    }

    recognition.onend = () => setListening(false)

    try {
      recognition.start()
    } catch {
      setListening(false)
      setError('Mic start nahi ho saka.')
    }
  }

  const clearChat = () => {
    recognitionRef.current?.stop()
    setListening(false)
    setMessages([])
    setQuestion('')
    setError('')
  }

  return (
    <div className="page-content subpage">
      <div className="page-title-block">
        <p className="eyebrow">ASK YOUR LEARNING FRIEND</p>
        <h2>Koi bhi sawal poochho 💡</h2>
        <p>Apni boli mein poochho, bina dare seekho.</p>
      </div>

      <section className="panel question-panel">
        <div className="question-illustration">🤖</div>
        <div className="question-bubble">
          Namaste! Main tumhara AI Saathi hoon. Mujhse kuch bhi poochho, main {language} mein aasan tareeke se samjhaunga. 😊
        </div>

        {messages.length > 0 && (
          <div style={{ textAlign: 'right', marginBottom: 12 }}>
            <button className="text-button" onClick={clearChat}>🗑️ Chat clear karo</button>
          </div>
        )}

        <div className="ai-chat-messages" style={{ display: 'flex', flexDirection: 'column', gap: 14, margin: '18px 0' }}>
          {messages.map((msg, index) => (
            <div key={index} style={{ display: 'flex', justifyContent: msg.role === 'user' ? 'flex-end' : 'flex-start' }}>
              <div style={{
                maxWidth: '88%',
                padding: '14px 16px',
                borderRadius: 16,
                background: msg.role === 'user' ? '#E9DFFF' : '#F6F3FA',
                color: '#32254C',
                lineHeight: 1.65,
                whiteSpace: 'pre-wrap',
                overflowWrap: 'anywhere',
              }}>
                <strong style={{ display: 'block', marginBottom: 6 }}>
                  {msg.role === 'user' ? '👧 Tumhara sawal' : '🤖 AI Saathi'}
                </strong>
                {msg.text}
              </div>
            </div>
          ))}

          {loading && (
            <div style={{ display: 'flex', justifyContent: 'flex-start' }}>
              <div style={{ padding: 14, borderRadius: 16, background: '#F6F3FA', color: '#6B568A' }}>
                🤖 AI Saathi soch raha hai… thoda intezaar karo
              </div>
            </div>
          )}
        </div>

        {error && (
          <div className="answer-card" style={{ border: '1px solid #F0B6B6', marginBottom: 14 }}>
            <span>⚠️ Connection message</span><p>{error}</p>
          </div>
        )}

        <div className="question-input-row">
          <input
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Apna sawal yahan likho..."
            disabled={loading}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                askQuestion()
              }
            }}
          />
          <button className="primary-button" onClick={() => askQuestion()} disabled={loading || !question.trim()}>
            {loading ? 'Soch raha…' : 'Poochho →'}
          </button>
        </div>

        <div style={{ textAlign: 'center', marginTop: 12 }}>
          <button className={`secondary-button ${listening ? 'recording' : ''}`} onClick={handleMic} disabled={loading}>
            {listening ? '⏹ Mic band karo' : '🎙️ Bolkar poochho'}
          </button>
          {listening && <p style={{ marginTop: 8 }}>Sun raha hoon… apna sawal bolo.</p>}
        </div>

        <div className="suggested-questions">
          <span>Try karo:</span>
          {['Artificial Intelligence kya hai?', 'Fraction samjhao', 'Paani kaise banta hai?'].map((q) => (
            <button key={q} onClick={() => setQuestion(q)} disabled={loading}>{q}</button>
          ))}
        </div>

        <div className="demo-note">
          💡 Koi bhi sawal poochho aur aasan tareeke se seekho. Har sawal tumhe kuch naya sikhata hai!
        </div>
      </section>
    </div>
  )
}

// ======================================================
// PARENT MODE
// ======================================================

function ParentPage({ profile }) {
  const [summary, setSummary] = useState(false)

  return (
    <div className="page-content subpage">
      <div className="page-title-block">
        <p className="eyebrow">PARENT COMPANION</p>
        <h2>Mata-Pita Mode 👨‍👩‍👧</h2>
        <p>Namaste, {profile?.full_name || 'Parent'}! Padhai ki jaankari, aasan boli mein.</p>
      </div>

      <section className="panel parent-panel">
        <div className="parent-illustration">👩🏽‍🌾📱</div>
        <h3>Aaj hamara bachcha kya seekha?</h3>
        <p>Button dabao aur aaj ki learning summary dekho.</p>

        <button className="primary-button" onClick={() => setSummary(!summary)}>
          {summary ? 'Summary chhupayein' : 'Aaj ki summary dekhein'} 🔊
        </button>

        {summary && (
          <div className="parent-summary">
            <strong>🌟 Aaj ki learning</strong>
            <p>
              Ye abhi sample learning summary hai. Student account ko Parent
              account se securely link karne ke baad yahan real progress dikhegi.
            </p>
            <strong>🏡 Ghar par practice</strong>
            <p>
              Bachche ko roz thoda padhne dein. Use dhyaan se sunein aur hausla badhayein.
            </p>
          </div>
        )}
      </section>
    </div>
  )
}

export default App