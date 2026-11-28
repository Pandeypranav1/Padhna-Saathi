
import { useEffect, useRef, useState } from 'react'
import { supabase } from './supabase'

const inputStyle = {
    width: '100%',
    padding: '12px 14px',
    border: '1px solid #e8e2f3',
    borderRadius: '10px',
    outline: 'none',
    fontSize: '13px',
    color: '#39265f',
    background: '#fff',
    boxSizing: 'border-box',
}

const labelStyle = {
    display: 'block',
    marginBottom: '7px',
    fontSize: '12px',
    fontWeight: 800,
    color: '#625477',
}

export default function AccountPage({ profile, onProfileUpdated }) {
    const fileRef = useRef(null)
    const [fullName, setFullName] = useState(profile?.full_name || '')
    const [mobileNumber, setMobileNumber] = useState(profile?.mobile_number || '')
    const [className, setClassName] = useState(profile?.class_name || '')
    const [schoolName, setSchoolName] = useState(profile?.school_name || '')
    const [avatarUrl, setAvatarUrl] = useState(profile?.avatar_url || '')
    const [saving, setSaving] = useState(false)
    const [uploading, setUploading] = useState(false)
    const [message, setMessage] = useState('')
    const [error, setError] = useState('')

    useEffect(() => {
        setFullName(profile?.full_name || '')
        setMobileNumber(profile?.mobile_number || '')
        setClassName(profile?.class_name || '')
        setSchoolName(profile?.school_name || '')
        setAvatarUrl(profile?.avatar_url || '')
    }, [profile])

    const uploadPhoto = async (event) => {
        const file = event.target.files?.[0]
        if (!file) return

        setMessage('')
        setError('')

        if (!file.type.startsWith('image/')) {
            setError('Kripya JPG, PNG ya WEBP image select karo.')
            return
        }

        if (file.size > 3 * 1024 * 1024) {
            setError('Photo 3 MB se chhoti honi chahiye.')
            return
        }

        setUploading(true)

        try {
            const { data: { user }, error: userError } = await supabase.auth.getUser()
            if (userError) throw userError
            if (!user) throw new Error('Login session nahi mili. Dobara login karo.')

            const extension = file.name.split('.').pop()?.toLowerCase() || 'jpg'
            const filePath = `${user.id}/profile-${Date.now()}.${extension}`

            const { error: uploadError } = await supabase.storage
                .from('profile-photos')
                .upload(filePath, file, {
                    cacheControl: '3600',
                    upsert: false,
                    contentType: file.type,
                })

            if (uploadError) throw uploadError

            const { data } = supabase.storage
                .from('profile-photos')
                .getPublicUrl(filePath)

            const newUrl = data.publicUrl

            const { data: updatedProfile, error: updateError } = await supabase
                .from('profiles')
                .update({ avatar_url: newUrl })
                .eq('id', user.id)
                .select()
                .single()

            if (updateError) throw updateError

            setAvatarUrl(newUrl)
            onProfileUpdated?.(updatedProfile)
            setMessage('Profile photo successfully update ho gayi! 💜')
        } catch (err) {
            console.error('Photo upload error:', err)
            setError(err.message || 'Photo upload nahi ho saki.')
        } finally {
            setUploading(false)
            if (fileRef.current) fileRef.current.value = ''
        }
    }

    const saveProfile = async (event) => {
        event.preventDefault()
        setSaving(true)
        setMessage('')
        setError('')

        try {
            const { data: { user }, error: userError } = await supabase.auth.getUser()
            if (userError) throw userError
            if (!user) throw new Error('Login session nahi mili.')

            if (!fullName.trim()) {
                throw new Error('Apna naam zaroor likho.')
            }

            const changes = {
                full_name: fullName.trim(),
                mobile_number: mobileNumber.trim() || null,
                class_name: profile.role === 'student' ? className.trim() || null : profile.class_name,
                school_name: profile.role === 'student' ? schoolName.trim() || null : profile.school_name,
                avatar_url: avatarUrl || null,
            }

            const { data, error: updateError } = await supabase
                .from('profiles')
                .update(changes)
                .eq('id', user.id)
                .select()
                .single()

            if (updateError) throw updateError

            onProfileUpdated?.(data)
            setMessage('Account details save ho gayi hain! 🎉')
        } catch (err) {
            console.error('Profile update error:', err)
            setError(err.message || 'Details save nahi ho sakin.')
        } finally {
            setSaving(false)
        }
    }

    return (
        <div className="page-content subpage">
            <div className="page-title-block">
                <p className="eyebrow">PERSONAL SETTINGS</p>
                <h2>My Account 👤</h2>
                <p>Apni personal details aur profile photo yahan update karo.</p>
            </div>

            <section className="panel" style={{ maxWidth: 760, margin: '0 auto' }}>
                <div style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 18,
                    flexWrap: 'wrap',
                    paddingBottom: 22,
                    borderBottom: '1px solid #eee9f5',
                    marginBottom: 24,
                }}>
                    <div style={{
                        width: 94,
                        height: 94,
                        borderRadius: '50%',
                        overflow: 'hidden',
                        background: '#efe8ff',
                        display: 'grid',
                        placeItems: 'center',
                        border: '4px solid #f3edff',
                        fontSize: 42,
                        color: '#7951c4',
                    }}>
                        {avatarUrl
                            ? <img src={avatarUrl} alt="Profile" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                            : '👤'}
                    </div>

                    <div style={{ flex: 1, minWidth: 180 }}>
                        <h3 style={{ margin: '0 0 5px', color: '#39265f' }}>
                            {profile.full_name || 'Your Profile'}
                        </h3>
                        <p style={{ margin: '0 0 12px', color: '#9289a7', fontSize: 12 }}>
                            {profile.role === 'parent' ? 'Parent Account' : 'Student Account'}
                        </p>
                        <input
                            ref={fileRef}
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            onChange={uploadPhoto}
                            style={{ display: 'none' }}
                        />
                        <button
                            type="button"
                            className="secondary-button"
                            disabled={uploading}
                            onClick={() => fileRef.current?.click()}
                        >
                            {uploading ? 'Photo upload ho rahi hai...' : '📷 Change Profile Photo'}
                        </button>
                        <p style={{ fontSize: 10, color: '#999', marginTop: 7 }}>
                            JPG, PNG ya WEBP · Maximum 3 MB
                        </p>
                    </div>
                </div>

                <form onSubmit={saveProfile}>
                    <div style={{ marginBottom: 17 }}>
                        <label style={labelStyle}>Full Name</label>
                        <input
                            style={inputStyle}
                            value={fullName}
                            onChange={(e) => setFullName(e.target.value)}
                            placeholder="Apna poora naam"
                            required
                        />
                    </div>

                    <div style={{ marginBottom: 17 }}>
                        <label style={labelStyle}>Email Address</label>
                        <input
                            style={{ ...inputStyle, background: '#f7f5fa', color: '#938ba2' }}
                            value={profile.email || ''}
                            readOnly
                        />
                        <small style={{ color: '#999', fontSize: 10 }}>
                            Email address yahan read-only hai.
                        </small>
                    </div>

                    <div style={{ marginBottom: 17 }}>
                        <label style={labelStyle}>Mobile Number</label>
                        <input
                            style={inputStyle}
                            type="tel"
                            value={mobileNumber}
                            onChange={(e) => setMobileNumber(e.target.value)}
                            placeholder="Apna mobile number"
                        />
                    </div>

                    {profile.role === 'student' && (
                        <>
                            <div style={{ marginBottom: 17 }}>
                                <label style={labelStyle}>Class</label>
                                <input
                                    style={inputStyle}
                                    value={className}
                                    onChange={(e) => setClassName(e.target.value)}
                                    placeholder="Jaise Class 3"
                                />
                            </div>

                            <div style={{ marginBottom: 17 }}>
                                <label style={labelStyle}>School Name</label>
                                <input
                                    style={inputStyle}
                                    value={schoolName}
                                    onChange={(e) => setSchoolName(e.target.value)}
                                    placeholder="Apne school ka naam"
                                />
                            </div>
                        </>
                    )}

                    {error && (
                        <div style={{ padding: 12, background: '#fff0f0', color: '#b94c4c', borderRadius: 9, fontSize: 12, marginBottom: 15 }}>
                            ⚠️ {error}
                        </div>
                    )}

                    {message && (
                        <div style={{ padding: 12, background: '#eff9f0', color: '#438651', borderRadius: 9, fontSize: 12, marginBottom: 15 }}>
                            ✓ {message}
                        </div>
                    )}

                    <button
                        type="submit"
                        className="primary-button"
                        disabled={saving || uploading}
                        style={{ width: '100%', padding: 13 }}
                    >
                        {saving ? 'Saving...' : '💾 Save Changes'}
                    </button>
                </form>
            </section>
        </div>
    )
}
