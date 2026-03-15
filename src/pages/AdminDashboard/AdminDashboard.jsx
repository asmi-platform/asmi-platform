import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import axios from 'axios'
import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import styles from './Admindashboard.module.css'

function formatPrice(p) {
	if (!p && p !== 0) return ''
	return new Intl.NumberFormat('uz-UZ').format(p).replace(/,/g, ' ')
}

function formatInputPrice(val) {
	if (!val && val !== 0) return ''
	const num = String(val).replace(/\D/g, '')
	if (!num) return ''
	return new Intl.NumberFormat('uz-UZ').format(num).replace(/,/g, ' ')
}

function parseInputPrice(val) {
	return String(val).replace(/\s/g, '').replace(/\D/g, '')
}

const EMPTY_PRODUCT = {
	name: '',
	description: '',
	price: '',
	old_price: '',
	image_url: '',
	category_id: '',
	stock: 0,
	featured: false,
	active: true,
	tags: '',
	// Electronics
	memory_id: '',
	color_id: '',
	// Clothing
	size: '',
	material: '',
	gender: '',
	// General
	weight: '',
	brand: '',
	warranty: '',
}

// Kategoriyaga mos fieldlar (slug asosida)
const CATEGORY_FEATURES = {
	// Elektronika / gadgets
	elektronika: ['memory', 'color', 'brand', 'warranty', 'weight'],
	telefon:     ['memory', 'color', 'brand', 'warranty', 'weight'],
	noutbuk:     ['memory', 'color', 'brand', 'warranty', 'weight'],
	gadget:      ['memory', 'color', 'brand', 'warranty'],

electronics:   ['memory', 'color', 'brand', 'warranty', 'weight'],
phones:        ['memory', 'color', 'brand', 'warranty'],
laptops:       ['memory', 'color', 'brand', 'warranty', 'weight'],

	// Kiyim-kechak
	kiyim:       ['size', 'color', 'material', 'gender', 'brand'],
	kiyimlar:    ['size', 'color', 'material', 'gender', 'brand'],
	poyabzal:   ['size', 'color', 'material', 'gender', 'brand'],
	accessories: ['size', 'color', 'material', 'brand'],
clothing:      ['size', 'color', 'material', 'gender', 'brand'],
shoes:         ['size', 'color', 'material', 'gender', 'brand'],

	// Uy-joy
	mebel:       ['color', 'material', 'weight', 'brand'],
	uyjoy:       ['color', 'material', 'weight', 'brand'],
home:          ['color', 'material', 'weight', 'brand'],
furniture:     ['color', 'material', 'weight', 'brand'],

	// Oziq-ovqat
	ovqat:       ['weight', 'brand'],
food:          ['weight', 'brand'],
}

const PREMIUM_COLORS = [
	{ name: 'Indigo Dream', hex: '#6366f1' },
	{ name: 'Deep Purple', hex: '#8b5cf6' },
	{ name: 'Emerald Sea', hex: '#10b981' },
	{ name: 'Rose Petal', hex: '#f43f5e' },
	{ name: 'Ocean Blue', hex: '#0ea5e9' },
	{ name: 'Sunset Orange', hex: '#f59e0b' },
	{ name: 'Midnight', hex: '#1e293b' },
	{ name: 'Clean White', hex: '#ffffff' },
]

// Slug orqali features ro'yxatini olamiz
function getCategoryFeatures(categories, categoryId) {
	if (!categoryId || !categories) return ['memory', 'color', 'brand']
	const cat = categories.find(c => String(c.id) === String(categoryId))
	if (!cat) return ['memory', 'color', 'brand']
	const slug = (cat.slug || cat.name || '').toLowerCase()
	// Exact match
	if (CATEGORY_FEATURES[slug]) return CATEGORY_FEATURES[slug]
	// Partial match
	for (const key of Object.keys(CATEGORY_FEATURES)) {
		if (slug.includes(key) || key.includes(slug)) return CATEGORY_FEATURES[key]
	}
	// Default: faqat rang va brend
	return ['color', 'brand']
}

const STAT_CARDS = stats => [
	{
		label: 'Jami mahsulot',
		value: stats?.totalProducts ?? 0,
		icon: '📦',
		color: '#6366f1',
		trend: '+12%',
	},
	{
		label: 'Kategoriyalar',
		value: stats?.totalCategories ?? 0,
		icon: '📂',
		color: '#a78bfa',
	},
	{
		label: 'Zaxira qiymati',
		value: `${formatPrice(stats?.totalInventoryValue || 0)} so'm`,
		icon: '💰',
		color: '#10b981',
	},
	{
		label: 'Tugagan',
		value: stats?.outOfStock ?? 0,
		icon: '❌',
		color: '#ef4444',
		critical: (stats?.outOfStock ?? 0) > 0,
	},
]

const TABS = editProduct => [
	{ id: 'products', label: '📦 Mahsulotlar' },
	{ id: 'categories', label: '📂 Kategoriyalar' },
	{ id: 'add', label: editProduct ? '✏️ Tahrirlash' : "➕ Qo'shish" },
	{ id: 'settings', label: '⚙️ Sozlamalar' },
]

export default function AdminDashboard() {
	const { admin, logout } = useAuth()
	const navigate = useNavigate()
	const qc = useQueryClient()

	const [tab, setTab] = useState('products')
	const [editProduct, setEditProduct] = useState(null)
	const [form, setForm] = useState(EMPTY_PRODUCT)
	const [imageFiles, setImageFiles] = useState([])
	const [imagePreviews, setImagePreviews] = useState([])
	
	// ── Generic Confirm Modal ──
	const [confirmState, setConfirmState] = useState({
		show: false,
		title: "Tasdiqlang",
		message: "",
		onConfirm: () => {},
		icon: "⚠️",
		isDanger: true,
		confirmText: "✓ Tasdiqlash",
		cancelText: "Bekor qilish"
	})

	const showConfirm = (options) => {
		setConfirmState({
			show: true,
			title: options.title || "Tasdiqlang",
			message: options.message || "Haqiqatdan ham ushbu amalni bajarmoqchimisiz?",
			onConfirm: options.onConfirm || (() => {}),
			icon: options.icon || "⚠️",
			isDanger: options.isDanger !== false,
			confirmText: options.confirmText || "✓ Ha",
			cancelText: options.cancelText || "Bekor qilish"
		})
	}

	const closeConfirm = () => setConfirmState(prev => ({ ...prev, show: false }))
	const { data: stats } = useQuery({
		queryKey: ['admin-stats'],
		queryFn: () => axios.get('/api/admin/stats').then(r => r.data),
	})

	const { data: products, isLoading } = useQuery({
		queryKey: ['admin-products'],
		queryFn: () => axios.get('/api/admin/products').then(r => r.data),
	})

	const { data: categories } = useQuery({
		queryKey: ['categories'],
		queryFn: () => axios.get('/api/categories').then(r => r.data),
	})


	const { data: memories } = useQuery({
		queryKey: ['memories'],
		queryFn: () => axios.get('/api/memories').then(r => r.data),
	})

	const { data: globalSettings, refetch: refetchSettings } = useQuery({
		queryKey: ['admin-settings'],
		queryFn: () => axios.get('/api/admin/settings').then(r => r.data),
		enabled: !!localStorage.getItem('token'),
	})

	const [profileForm, setProfileForm] = useState({
		username: admin?.username || 'admin',
		currentPassword: '',
		newPassword: '',
		confirmPassword: '',
	})

	const [shopForm, setShopForm] = useState({
		shop_name: '',
		shop_description: '',
		contact_phone: '',
		contact_telegram: '',
		accent_color: '#6366f1',
		card_number: '',
		card_receiver: '',
	})

	useEffect(() => {
		if (globalSettings) {
			setShopForm({
				shop_name: globalSettings.shop_name || '',
				shop_description: globalSettings.shop_description || '',
				contact_phone: globalSettings.contact_phone || '',
				contact_telegram: globalSettings.contact_telegram || '',
				accent_color: globalSettings.accent_color || '#6366f1',
				card_number: globalSettings.card_number || '',
				card_receiver: globalSettings.card_receiver || '',
			})
		}
	}, [globalSettings])

	const { data: colors } = useQuery({
		queryKey: ['colors'],
		queryFn: () => axios.get('/api/colors').then(r => r.data),
	})

	const createMutation = useMutation({
		mutationFn: fd =>
			axios.post('/api/admin/products', fd, {
				headers: { 'Content-Type': 'multipart/form-data' },
			}),
		onSuccess: () => {
			toast.success("Mahsulot qo'shildi!")
			qc.invalidateQueries({ queryKey: ['admin-products'] })
			qc.invalidateQueries({ queryKey: ['admin-stats'] })
			resetForm()
			setTab('products')
		},
		onError: e => toast.error(e.response?.data?.error || 'Xato'),
	})

	const updateMutation = useMutation({
		mutationFn: ({ id, fd }) =>
			axios.put(`/api/admin/products/${id}`, fd, {
				headers: { 'Content-Type': 'multipart/form-data' },
			}),
		onSuccess: () => {
			toast.success('Yangilandi!')
			qc.invalidateQueries({ queryKey: ['admin-products'] })
			resetForm()
			setTab('products')
		},
		onError: e => toast.error(e.response?.data?.error || 'Xato'),
	})

	const deleteMutation = useMutation({
		mutationFn: id => axios.delete(`/api/admin/products/${id}`),
		onSuccess: () => {
			toast.success("O'chirildi")
			qc.invalidateQueries({ queryKey: ['admin-products'] })
			qc.invalidateQueries({ queryKey: ['admin-stats'] })
			closeConfirm()
		},
	})

	const resetForm = () => {
		setForm(EMPTY_PRODUCT)
		setEditProduct(null)
		setImageFiles([])
		setImagePreviews([])
	}

	// ── Category CRUD ──
	const [categoryForm, setCategoryForm] = useState({ name: '', icon: '📁' })
	const [editCategory, setEditCategory] = useState(null)

	const categoryMutations = {
		create: useMutation({
			mutationFn: data => axios.post('/api/admin/categories', data),
			onSuccess: () => {
				toast.success("Kategoriya qo'shildi!")
				qc.invalidateQueries({ queryKey: ['categories'] })
				setCategoryForm({ name: '', icon: '📁' })
			},
			onError: e => toast.error(e.response?.data?.error || 'Xato'),
		}),
		update: useMutation({
			mutationFn: ({ id, data }) => axios.put(`/api/admin/categories/${id}`, data),
			onSuccess: () => {
				toast.success('Kategoriya yangilandi!')
				qc.invalidateQueries({ queryKey: ['categories'] })
				setEditCategory(null)
				setCategoryForm({ name: '', icon: '📁' })
			},
			onError: e => toast.error(e.response?.data?.error || 'Xato'),
		}),
		delete: useMutation({
			mutationFn: id => axios.delete(`/api/admin/categories/${id}`),
			onSuccess: () => {
				toast.success("Kategoriya o'chirildi")
				qc.invalidateQueries({ queryKey: ['categories'] })
				qc.invalidateQueries({ queryKey: ['admin-stats'] })
				closeConfirm()
			},
			onError: e => toast.error(e.response?.data?.error || 'Xato'),
		}),
	}

	const handleCategorySubmit = e => {
		e.preventDefault()
		if (editCategory) {
			categoryMutations.update.mutate({ id: editCategory.id, data: categoryForm })
		} else {
			categoryMutations.create.mutate(categoryForm)
		}
	}
	const openEdit = product => {
		setEditProduct(product)
		setForm({
			name: product.name ?? '',
			description: product.description ?? '',
			price: product.price ?? '',
			old_price: product.old_price ?? '',
			image_url: product.image_url ?? '',
			category_id: product.category_id ?? '',
			stock: product.stock ?? 0,
			featured: product.featured ?? false,
			active: product.active !== false,
			tags: (product.tags ?? []).join(', '),
			memory_id: product.memory_id ?? '',
			color_id: product.color_id ?? '',
			size: product.size ?? '',
			material: product.material ?? '',
			gender: product.gender ?? '',
			weight: product.weight ?? '',
			brand: product.brand ?? '',
			warranty: product.warranty ?? '',
		})
		const existing = product.images?.length
			? product.images
			: product.image_url
				? [product.image_url]
				: []
		setImagePreviews(existing)
		setImageFiles([])
		setTab('add')
	}

	const handleImageChange = e => {
		const files = Array.from(e.target.files)
		if (!files.length) return
		setImageFiles(prev => [...prev, ...files])
		files.forEach(file => {
			const reader = new FileReader()
			reader.onload = ev =>
				setImagePreviews(prev => [...prev, ev.target.result])
			reader.readAsDataURL(file)
		})
	}

	const removeImage = index => {
		setImagePreviews(prev => prev.filter((_, i) => i !== index))
		setImageFiles(prev => {
			const existingCount = imagePreviews.length - imageFiles.length
			const fileIndex = index - existingCount
			if (fileIndex < 0) return prev
			return prev.filter((_, i) => i !== fileIndex)
		})
	}

	const handleSubmit = e => {
		e.preventDefault()
		if (!form.name || !form.price) return toast.error('Nom va narx majburiy')
		const fd = new FormData()
		Object.entries(form).forEach(([k, v]) => {
			if (v !== '' && v !== null && v !== undefined) fd.append(k, v)
		})
		imageFiles.forEach(file => fd.append('images', file))
		if (editProduct) {
			updateMutation.mutate({ id: editProduct.id, fd })
		} else {
			createMutation.mutate(fd)
		}
	}

	const handleProfileSubmit = async e => {
		e.preventDefault()
		if (profileForm.newPassword && profileForm.newPassword !== profileForm.confirmPassword) {
			return toast.error("Yangi parollar mos kelmadi")
		}

		try {
			const res = await axios.put('/api/admin/profile', {
				username: profileForm.username,
				currentPassword: profileForm.currentPassword,
				newPassword: profileForm.newPassword || undefined,
			})
			toast.success(res.data.message)
			setProfileForm({
				username: admin?.username || 'admin',
				currentPassword: '',
				newPassword: '',
				confirmPassword: '',
			})
			setTimeout(handleLogout, 2000)
		} catch (err) {
			toast.error(err.response?.data?.error || 'Profil yangilashda xato')
		}
	}

	const handleSettingsSubmit = async e => {
		e.preventDefault()
		try {
			await axios.put('/api/admin/settings', shopForm)
			toast.success("Do'kon sozlamalari saqlandi")
			qc.invalidateQueries({ queryKey: ['admin-stats'] })
			refetchSettings()
			// Tozalash — user shuni so'radi
			setShopForm({
				shop_name: '',
				shop_description: '',
				contact_phone: '',
				contact_telegram: '',
				accent_color: '#6366f1',
				card_number: '',
				card_receiver: '',
			})
		} catch (err) {
			toast.error(err.response?.data?.error || 'Saqlashda xato')
		}
	}

	const handleLogout = () => {
		logout()
		navigate('/')
		toast.success('Chiqildi')
	}

	const patchForm = key => e => setForm(f => ({ ...f, [key]: e.target.value }))
	
	const patchPriceForm = key => e => {
		const raw = parseInputPrice(e.target.value)
		setForm(f => ({ ...f, [key]: raw }))
	}
	const patchFormBool = key => e =>
		setForm(f => ({ ...f, [key]: e.target.checked }))
	const isSubmitting = createMutation.isPending || updateMutation.isPending

	const selectedColor = (colors ?? []).find(
		c => String(c.id) === String(form.color_id),
	)

	const activeFeatures = getCategoryFeatures(categories, form.category_id)

	return (
		<div className={styles.page}>
			{/* ───── Navbar ───── */}
			<header className={`glass ${styles.navbar}`}>
				<div className={styles.navBrand}>
					<div className={styles.navLogo}>⚙️</div>
					<span className={styles.navTitle}>Admin Panel</span>
					<span className={`badge badge-accent ${styles.navVersion}`}>
						v1.0
					</span>
				</div>
				<div className={styles.navActions}>
					<span className={styles.navUser}>👤 {admin?.username.toUpperCase() || 'ADMIN'}</span>
					<button 
						className={`btn btn-outline ${styles.settingNavBtn} ${tab === 'settings' ? styles.settingNavActive : ''}`}
						onClick={() => setTab('settings')}
						title="Sozlamalar"
					>
						⚙️
					</button>
					<button className={`btn ${styles.logoutBtn}`} onClick={handleLogout} title="Chiqish">
						<span className={styles.btnText}>Chiqish</span>
						<span className={styles.btnIcon}>🚪</span>
					</button>
					<button
						onClick={() => navigate('/')}
						className={`btn btn-primary ${styles.storeBtn}`}
						title="Do'konga o'tish"
					>
						<span className={styles.btnText}>Do'konga o'tish →</span>
						<span className={styles.btnIcon}>🛍️</span>
					</button>
				</div>
			</header>

			{/* ───── Main ───── */}
			<main className={styles.main}>
				{/* Stats */}
				<div className={styles.statsGrid}>
					{STAT_CARDS(stats).map((s, i) => (
						<motion.div
							key={s.label}
							initial={{ opacity: 0, y: 20 }}
							animate={{ opacity: 1, y: 0 }}
							transition={{ delay: i * 0.05 }}
							className={`${styles.statCard} ${s.critical ? styles.statCardCritical : ''}`}
						>
							<div className={styles.statOrb} style={{ background: s.color }} />
							<div className={styles.statHeader}>
								<div className={styles.statIcon} style={{ color: s.color }}>{s.icon}</div>
								{s.trend && <span className={styles.statTrend}>{s.trend} ↑</span>}
							</div>
							<div className={styles.statValue} style={{ color: s.color }}>
								{s.value}
							</div>
							<div className={styles.statLabel}>{s.label}</div>
							<div className={styles.statProgressBar}>
								<div className={styles.statProgressFill} style={{ background: s.color, width: '65%' }} />
							</div>
						</motion.div>
					))}
				</div>

				{/* Tabs */}
				<div className={styles.tabs}>
					{TABS(editProduct).map(t => (
						<button
							key={t.id}
							onClick={() => {
								if (t.id === 'products' && editProduct) resetForm()
								setTab(t.id)
							}}
							className={`${styles.tabBtn} ${tab === t.id ? styles.tabBtnActive : ''}`}
						>
							{t.label}
						</button>
					))}
				</div>

				<AnimatePresence mode='wait'>
					{/* ── Products List ── */}
					{tab === 'products' && (
						<motion.div
							key='products'
							initial={{ opacity: 0 }}
							animate={{ opacity: 1 }}
							exit={{ opacity: 0 }}
						>
							{isLoading ? (
								<div className={styles.skeletonList}>
									{Array.from({ length: 5 }).map((_, i) => (
										<div key={i} className={`shimmer ${styles.skeletonRow}`} />
									))}
								</div>
							) : (
								<div className={styles.table}>
									<div className={styles.tableHeader}>
										<span>Rasm</span>
										<span>Nomi</span>
										<span>Narxi</span>
										<span>💾 Xotira</span>
										<span>🎨 Rang</span>
										<span>Stok</span>
										<span>Status</span>
										<span>Amallar</span>
									</div>

									{!products?.length ? (
										<div className={styles.tableEmpty}>
											<div className={styles.tableEmptyIcon}>📦</div>
											<p>Hali mahsulot qo'shilmagan</p>
											<button
												className='btn btn-primary'
												style={{ marginTop: 16 }}
												onClick={() => setTab('add')}
											>
												Birinchi mahsulotni qo'shish →
											</button>
										</div>
									) : (
										products.map((p, i) => (
											<motion.div
												key={p.id}
												initial={{ opacity: 0, x: -10 }}
												animate={{ opacity: 1, x: 0 }}
												transition={{ delay: i * 0.02 }}
												className={styles.tableRow}
												whileHover={{
													backgroundColor: 'rgba(99,102,241,0.03)',
												}}
											>
												<img
													src={
														p.image_url ||
														'https://images.unsplash.com/photo-1586023492125-27b2c045efd7?w=100'
													}
													alt={p.name}
													className={styles.productThumb}
													onError={e => {
														e.target.src =
															'https://images.unsplash.com/photo-1586023492125-27b2c045efd7?w=100'
													}}
												/>
												<div className={styles.productInfo}>
													<div className={styles.productName}>{p.name}</div>
													<div className={styles.productCategory}>
														{p.category_name || 'Kategoriyasiz'}
													</div>
												</div>
												<div className={styles.productPrice}>
													<div className={styles.priceMain}>
														{formatPrice(p.price)} so'm
													</div>
													{p.old_price && (
														<div className={styles.priceOld}>
															{formatPrice(p.old_price)} so'm
														</div>
													)}
												</div>
												<div
													style={{
														fontSize: 12,
														color: 'var(--text-secondary)',
													}}
												>
													{p.memory_name || '—'}
												</div>
												<div
													style={{
														display: 'flex',
														alignItems: 'center',
														gap: 6,
													}}
												>
													{p.color_hex && (
														<div
															style={{
																width: 12,
																height: 12,
																borderRadius: '50%',
																background: p.color_hex,
																border: '1px solid rgba(255,255,255,0.2)',
																flexShrink: 0,
															}}
														/>
													)}
													<span
														style={{
															fontSize: 12,
															color: 'var(--text-secondary)',
														}}
													>
														{p.color_name || '—'}
													</span>
												</div>
												<span
													className={`badge ${p.stock === 0 ? 'badge-danger' : p.stock < 10 ? 'badge-warning' : 'badge-success'}`}
												>
													{p.stock}
												</span>
												<span
													className={`badge ${p.active ? 'badge-success' : 'badge-danger'}`}
												>
													{p.active ? 'Aktiv' : 'Yashirin'}
												</span>
												<div className={styles.rowActions}>
													<button
														className={`btn btn-outline ${styles.actionBtn}`}
														onClick={() => openEdit(p)}
													>
														✏️
													</button>
													<button
														className={`btn btn-danger ${styles.actionBtn}`}
														onClick={() => showConfirm({
															title: "O'chirishni tasdiqlang",
															message: `"${p.name}" mahsulotini o'chirasizmi? Bu amalni qaytarib bo'lmaydi.`,
															icon: "🗑️",
															onConfirm: () => deleteMutation.mutate(p.id)
														})}
													>
														🗑️
													</button>
												</div>
											</motion.div>
										))
									)}
								</div>
							)}
						</motion.div>
					)}

					{/* ── Add / Edit Form ── */}
					{tab === 'add' && (
						<motion.div
							key='add'
							initial={{ opacity: 0, y: 10 }}
							animate={{ opacity: 1, y: 0 }}
							exit={{ opacity: 0 }}
						>
							<div className={styles.formCard}>
								<h2 className={styles.formTitle}>
									{editProduct
										? `"${editProduct.name}" ni tahrirlash`
										: "Yangi mahsulot qo'shish"}
								</h2>

								<form onSubmit={handleSubmit}>
									<div className={styles.formGrid}>
										<FormField label='Mahsulot nomi *'>
											<input
												type='text'
												placeholder='iPhone 15 Pro'
												value={form.name}
												onChange={patchForm('name')}
												required
											/>
										</FormField>

										<FormField label='Kategoriya'>
											<select
												value={form.category_id}
												onChange={patchForm('category_id')}
											>
												<option value=''>Kategoriya tanlang</option>
												{(categories ?? []).map(c => (
													<option key={c.id} value={c.id}>
														{c.icon} {c.name}
													</option>
												))}
											</select>
										</FormField>

										<FormField label="Narxi (so'm) *">
											<input
												type='text'
												placeholder='1 299 000'
												value={formatInputPrice(form.price)}
												onChange={patchPriceForm('price')}
												required
											/>
										</FormField>
										
										<FormField label='Eski narxi (ixtiyoriy)'>
											<input
												type='text'
												placeholder='1 599 000'
												value={formatInputPrice(form.old_price)}
												onChange={patchPriceForm('old_price')}
											/>
										</FormField>

										<FormField label='Stok miqdori'>
											<input
												type='number'
												value={form.stock}
												onChange={patchForm('stock')}
												min={0}
											/>
										</FormField>

										<FormField label='Teglar (vergul bilan)'>
											<input
												type='text'
												placeholder='yangi, chegirma, premium'
												value={form.tags}
												onChange={patchForm('tags')}
											/>
										</FormField>

										{/* ── Dinamik xususiyatlar ── */}
										{activeFeatures.includes('memory') && (
											<FormField label='💾 Xotira (RAM / Storage)'>
												<select value={form.memory_id} onChange={patchForm('memory_id')}>
													<option value=''>— Tanlang —</option>
													{(memories ?? []).map(m => (
														<option key={m.id} value={m.id}>{m.name}</option>
													))}
												</select>
											</FormField>
										)}

										{activeFeatures.includes('color') && (
											<FormField label='🎨 Rang'>
												<select value={form.color_id} onChange={patchForm('color_id')}>
													<option value=''>— Tanlang —</option>
													{(colors ?? []).map(c => (
														<option key={c.id} value={c.id}>{c.icon} {c.name}</option>
													))}
												</select>
												{selectedColor && (
													<div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8 }}>
														<div style={{ width: 20, height: 20, borderRadius: '50%', background: selectedColor.color, border: '2px solid rgba(255,255,255,0.2)', flexShrink: 0 }} />
														<span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>{selectedColor.name}</span>
													</div>
												)}
											</FormField>
										)}

										{activeFeatures.includes('size') && (
											<FormField label="📐 O'lcham (Razmer)">
												<select value={form.size} onChange={patchForm('size')}>
													<option value=''>— Tanlang —</option>
													{['XS','S','M','L','XL','XXL','XXXL','36','37','38','39','40','41','42','43','44','45'].map(s => (
														<option key={s} value={s}>{s}</option>
													))}
												</select>
											</FormField>
										)}

										{activeFeatures.includes('material') && (
											<FormField label='🧵 Material'>
												<select value={form.material} onChange={patchForm('material')}>
													<option value=''>— Tanlang —</option>
													{['Paxta (100%)','Paxta/Elastan','Teri','Sun\'iy teri','Yung','Ipak','Linen','Poliester','Nylon','Denim'].map(m => (
														<option key={m} value={m}>{m}</option>
													))}
												</select>
											</FormField>
										)}

										{activeFeatures.includes('gender') && (
											<FormField label='👤 Jinsi'>
												<select value={form.gender} onChange={patchForm('gender')}>
													<option value=''>— Tanlang —</option>
													<option value='erkak'>Erkak</option>
													<option value='ayol'>Ayol</option>
													<option value='unisex'>Unisex</option>
													<option value='bola'>Bola</option>
												</select>
											</FormField>
										)}

										{activeFeatures.includes('brand') && (
											<FormField label='🏷️ Brend'>
												<input
													type='text'
													placeholder='Apple, Samsung, Nike...'
													value={form.brand}
													onChange={patchForm('brand')}
												/>
											</FormField>
										)}

										{activeFeatures.includes('warranty') && (
											<FormField label='🛡️ Kafolat'>
												<select value={form.warranty} onChange={patchForm('warranty')}>
													<option value=''>— Tanlang —</option>
													{['1 oy','3 oy','6 oy','1 yil','2 yil','3 yil','Kafolatsiz'].map(w => (
														<option key={w} value={w}>{w}</option>
													))}
												</select>
											</FormField>
										)}

										{activeFeatures.includes('weight') && (
											<FormField label="⚖️ Og'irligi">
												<input
													type='text'
													placeholder='250g, 1.5kg...'
													value={form.weight}
													onChange={patchForm('weight')}
											/>
											</FormField>
										)}
									</div>

									<div className={styles.formFullWidth}>
										<FormField label='Tavsif'>
											<textarea
												placeholder="Mahsulot haqida batafsil ma'lumot..."
												value={form.description}
												onChange={patchForm('description')}
												rows={4}
												className={styles.textarea}
											/>
										</FormField>
									</div>

									{/* ── Rasm yuklash ── */}
									<div className={styles.imageSection}>
										<div className={styles.imageSectionHeader}>
											<span className={styles.fieldLabel}>
												📸 Rasmlar ({imagePreviews.length} ta)
											</span>
											{imagePreviews.length > 0 && (
												<button
													type='button'
													className={styles.clearAllBtn}
													onClick={() => {
														setImageFiles([])
														setImagePreviews([])
													}}
												>
													Hammasini tozalash
												</button>
											)}
										</div>

										<label className={styles.dropZone}>
											<input
												type='file'
												accept='image/*'
												multiple
												onChange={handleImageChange}
												className={styles.fileInputHidden}
											/>
											<div className={styles.dropZoneContent}>
												<span className={styles.dropZoneIcon}>🖼️</span>
												<span className={styles.dropZoneText}>
													Rasmlarni tanlang yoki shu yerga tashlang
												</span>
												<span className={styles.dropZoneHint}>
													PNG, JPG, WEBP — maksimal 10 ta
												</span>
											</div>
										</label>

										<FormField label="Yoki URL orqali qo'shing">
											<div className={styles.urlRow}>
												<input
													type='url'
													placeholder='https://example.com/image.jpg'
													value={form.image_url}
													onChange={patchForm('image_url')}
												/>
												<button
													type='button'
													className={styles.urlAddBtn}
													onClick={() => {
														if (!form.image_url) return
														setImagePreviews(prev => [...prev, form.image_url])
														setForm(f => ({ ...f, image_url: '' }))
													}}
												>
													Qo'shish
												</button>
											</div>
										</FormField>

										{imagePreviews.length > 0 && (
											<div className={styles.previewGrid}>
												{imagePreviews.map((src, i) => (
													<div key={i} className={styles.previewItem}>
														{i === 0 && (
															<span className={styles.mainBadge}>Asosiy</span>
														)}
														<img
															src={src}
															alt={`Rasm ${i + 1}`}
															className={styles.previewImg}
															onError={e => (e.target.style.display = 'none')}
														/>
														<button
															type='button'
															className={styles.removeBtn}
															onClick={() => removeImage(i)}
															aria-label="Rasmni o'chirish"
														>
															✕
														</button>
													</div>
												))}
											</div>
										)}
									</div>

									<div className={styles.checkboxGroup}>
										{[
											{ key: 'featured', label: '⭐ Featured mahsulot' },
											{ key: 'active', label: "✅ Aktiv (ko'rinadigan)" },
										].map(cb => (
											<label key={cb.key} className={styles.checkboxLabel}>
												<input
													type='checkbox'
													checked={form[cb.key]}
													onChange={patchFormBool(cb.key)}
													className={styles.checkbox}
												/>
												<span className={styles.checkboxText}>{cb.label}</span>
											</label>
										))}
									</div>

									<div className={styles.formActions}>
										<motion.button
											type='submit'
											whileHover={{ scale: 1.02 }}
											whileTap={{ scale: 0.97 }}
											className={`btn btn-primary ${styles.submitBtn}`}
											disabled={isSubmitting}
										>
											{isSubmitting ? (
												<>
													<span
														className='spinner'
														style={{ width: 16, height: 16, borderWidth: 2 }}
													/>{' '}
													Saqlanmoqda...
												</>
											) : editProduct ? (
												'✏️ Yangilash'
											) : (
												"➕ Qo'shish"
											)}
										</motion.button>
										<button
											type='button'
											className='btn btn-outline'
											onClick={() => {
												resetForm()
												setTab('products')
											}}
										>
											Bekor qilish
										</button>
									</div>
								</form>
							</div>
						</motion.div>
					)}

					{/* ── Categories Management ── */}
					{tab === 'categories' && (
						<motion.div
							key='categories'
							initial={{ opacity: 0, y: 10 }}
							animate={{ opacity: 1, y: 0 }}
							exit={{ opacity: 0 }}
							className={styles.categoriesPage}
						>
							<div className={styles.settingsGrid}>
								{/* Category Form */}
								<div className={styles.formCard}>
									<h2 className={styles.formTitle}>
										{editCategory ? '📂 Kategoriyani tahrirlash' : "📂 Yangi kategoriya qo'shish"}
									</h2>
									<form onSubmit={handleCategorySubmit} className={styles.formGrid}>
										<FormField label='Kategoriya nomi *'>
											<input
												type='text'
												value={categoryForm.name}
												onChange={e => setCategoryForm({ ...categoryForm, name: e.target.value })}
												placeholder='Masalan: Aksessuarlar'
												required
											/>
										</FormField>
										<FormField label='Ikonka (Emoji)'>
											<input
												type='text'
												value={categoryForm.icon}
												onChange={e => setCategoryForm({ ...categoryForm, icon: e.target.value })}
												placeholder='🕶️'
											/>
										</FormField>
										<div className={styles.formActions}>
											<button type='submit' className='btn btn-primary' disabled={categoryMutations.create.isPending || categoryMutations.update.isPending}>
												{editCategory ? '✏️ Yangilash' : "➕ Qo'shish"}
											</button>
											{editCategory && (
												<button 
													type='button' 
													className='btn btn-outline' 
													onClick={() => {
														setEditCategory(null)
														setCategoryForm({ name: '', icon: '📁' })
													}}
												>
													Bekor qilish
												</button>
											)}
										</div>
									</form>
								</div>

								{/* Categories List */}
								<div className={styles.formCard}>
									<h2 className={styles.formTitle}>📂 Mavjud kategoriyalar</h2>
									<div className={styles.categoryList}>
										{(categories ?? []).map(cat => (
											<div key={cat.id} className={styles.categoryItem}>
												<div className={styles.categoryInfo}>
													<span className={styles.catIcon}>{cat.icon}</span>
													<div className={styles.catDetails}>
														<div className={styles.catName}>{cat.name}</div>
														<div className={styles.catSlug}>/{cat.slug}</div>
													</div>
												</div>
												<div className={styles.categoryActions}>
													<button 
														className={styles.iconBtn} 
														onClick={() => {
															setEditCategory(cat)
															setCategoryForm({ name: cat.name, icon: cat.icon })
														}}
													>
														✏️
													</button>
													<button 
														className={`${styles.iconBtn} ${styles.btnDel}`}
														onClick={() => showConfirm({
															title: "Kategoriyani o'chirish",
															message: `"${cat.name}" kategoriyasini o'chirasizmi?`,
															icon: "📂",
															onConfirm: () => categoryMutations.delete.mutate(cat.id)
														})}
													>
														🗑️
													</button>
												</div>
											</div>
										))}
									</div>
								</div>
							</div>
						</motion.div>
					)}

					{/* ── Settings View ── */}
					{tab === 'settings' && (
						<motion.div
							key='settings'
							initial={{ opacity: 0, y: 10 }}
							animate={{ opacity: 1, y: 0 }}
							exit={{ opacity: 0 }}
							className={styles.settingsPage}
						>
							<div className={styles.settingsGrid}>
								{/* Shop Settings */}
								<div className={styles.formCard}>
									<h2 className={styles.formTitle}>🏪 Do'kon sozlamalari</h2>
									<form onSubmit={handleSettingsSubmit} className={styles.formGrid}>
										<FormField label="Do'kon nomi">
											<input
												type='text'
												value={shopForm.shop_name}
												onChange={e => setShopForm({ ...shopForm, shop_name: e.target.value })}
												placeholder="Mening Do'konim"
												required
											/>
										</FormField>
										<FormField label="Do'kon tavsifi">
											<textarea
												rows={3}
												value={shopForm.shop_description}
												onChange={e => setShopForm({ ...shopForm, shop_description: e.target.value })}
												placeholder="Eng yaxshi mahsulotlar..."
											/>
										</FormField>
										<FormField label="Telefon (bog'lanish)">
											<input
												type='text'
												value={shopForm.contact_phone}
												onChange={e => setShopForm({ ...shopForm, contact_phone: e.target.value })}
												placeholder="+998..."
											/>
										</FormField>
										<FormField label="Telegram (username)">
											<input
												type='text'
												value={shopForm.contact_telegram}
												onChange={e => setShopForm({ ...shopForm, contact_telegram: e.target.value })}
												placeholder="@username"
											/>
										</FormField>
										<FormField label="Asosiy rang (Accent)">
											<div className={styles.colorGrid}>
												{PREMIUM_COLORS.map(c => (
													<button
														key={c.hex}
														type='button'
														className={`${styles.colorSwatch} ${shopForm.accent_color === c.hex ? styles.colorSwatchActive : ''}`}
														style={{ background: c.hex }}
														onClick={() => setShopForm({ ...shopForm, accent_color: c.hex })}
														title={c.name}
													>
														{shopForm.accent_color === c.hex && <span className={styles.colorCheck}>✓</span>}
													</button>
												))}
											</div>
											<div className={styles.customColorInput}>
												<input
													type='color'
													value={shopForm.accent_color}
													onChange={e => setShopForm({ ...shopForm, accent_color: e.target.value })}
												/>
												<span className={styles.hexText}>{shopForm.accent_color}</span>
											</div>
										</FormField>
										<div className={styles.settingsActions}>
											<button type='submit' className='btn btn-primary' disabled={isSubmitting}>
												{isSubmitting ? 'Saqlanmoqda...' : '💾 Saqlash'}
											</button>
										</div>
									</form>
								</div>

								{/* To'lov sozlamalari */}
								<div className={styles.formCard} style={{ marginTop: 24 }}>
									<div className={styles.cardHeader}>
										<h2 className={styles.cardTitle}>💳 To'lov Sozlamalari (Plastik Karta)</h2>
									</div>
									<form className={styles.settingsForm} onSubmit={handleSettingsSubmit}>
										<div className={styles.formGrid}>
											<FormField label="Karta raqami">
												<input
													type='text'
													value={shopForm.card_number}
													onChange={e => {
														let val = e.target.value.replace(/\D/g, '')
														let formatted = ''
														for (let i = 0; i < val.length; i += 4) {
															formatted += val.substring(i, i + 4) + ' '
														}
														setShopForm({ ...shopForm, card_number: formatted.trim().substring(0, 19) })
													}}
													placeholder="8600 1234 5678 9012"
												/>
											</FormField>
											<FormField label="Karta egasi ismi (F.I.SH)">
												<input
													type='text'
													value={shopForm.card_receiver}
													onChange={e => setShopForm({ ...shopForm, card_receiver: e.target.value.toUpperCase() })}
													placeholder="TOSHPULATOV ESHMAT"
												/>
											</FormField>
										</div>
										<div className={styles.settingsActions}>
											<button type='submit' className='btn btn-primary' disabled={isSubmitting}>
												{isSubmitting ? 'Saqlanmoqda...' : '💾 To\'lov sozlamalarini saqlash'}
											</button>
										</div>
									</form>
								</div>

								{/* Profile Security */}
								<div className={styles.formCard}>
									<h2 className={styles.formTitle}>🔐 Xavfsizlik</h2>
									<form onSubmit={handleProfileSubmit} className={styles.formGrid}>
										<FormField label="Username">
											<input
												type='text'
												value={profileForm.username}
												onChange={e => setProfileForm({ ...profileForm, username: e.target.value })}
												required
											/>
										</FormField>
										<FormField label="Hozirgi parol">
											<input
												type='password'
												value={profileForm.currentPassword}
												onChange={e => setProfileForm({ ...profileForm, currentPassword: e.target.value })}
												required
											/>
										</FormField>
										<hr className={styles.divider} />
										<FormField label="Yangi parol (ixtiyoriy)">
											<input
												type='password'
												value={profileForm.newPassword}
												onChange={e => setProfileForm({ ...profileForm, newPassword: e.target.value })}
												placeholder="••••••••"
											/>
										</FormField>
										<FormField label="Yangi parolni tasdiqlash">
											<input
												type='password'
												value={profileForm.confirmPassword}
												onChange={e => setProfileForm({ ...profileForm, confirmPassword: e.target.value })}
												placeholder="••••••••"
											/>
										</FormField>
										<div className={styles.formActions}>
											<button type='submit' className='btn btn-outline' disabled={isSubmitting}>
												{isSubmitting ? 'Yangilanmoqda...' : '🔄 Profilni yangilash'}
											</button>
										</div>
									</form>
								</div>
							</div>
						</motion.div>
					)}
					
				</AnimatePresence>
			</main>

			{/* ───── Generic Confirm Modal ───── */}
			<AnimatePresence>
				{confirmState.show && (
					<motion.div
						initial={{ opacity: 0 }}
						animate={{ opacity: 1 }}
						exit={{ opacity: 0 }}
						className={styles.modalOverlay}
						onClick={e =>
							e.target === e.currentTarget && closeConfirm()
						}
					>
						<motion.div
							initial={{ scale: 0.9, opacity: 0 }}
							animate={{ scale: 1, opacity: 1 }}
							exit={{ scale: 0.9, opacity: 0 }}
							className={`glass ${styles.modal}`}
						>
							<div className={styles.modalIcon}>{confirmState.icon}</div>
							<h3 className={styles.modalTitle}>{confirmState.title}</h3>
							<p className={styles.modalBody}>
								{confirmState.message}
							</p>
							<div className={styles.modalActions}>
								<button
									className='btn btn-outline'
									onClick={closeConfirm}
								>
									{confirmState.cancelText}
								</button>
								<button
									className={`btn ${confirmState.isDanger ? 'btn-danger' : 'btn-primary'}`}
									onClick={() => {
										confirmState.onConfirm()
									}}
									disabled={deleteMutation.isPending || categoryMutations.delete.isPending}
								>
									{deleteMutation.isPending || categoryMutations.delete.isPending
										? "Bajarilmoqda..."
										: confirmState.confirmText}
								</button>
							</div>
						</motion.div>
					</motion.div>
				)}
			</AnimatePresence>
		</div>
	)
}

function FormField({ label, children }) {
	return (
		<div className={styles.field}>
			<label className={styles.fieldLabel}>{label}</label>
			{children}
		</div>
	)
}
