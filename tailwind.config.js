/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    // ブレークポイント設定：レイアウト用に標準的なブレークポイントを復元
    // ただし文字サイズ等の拡大には使用しない運用とする
    screens: {
      'xs': '375px',
      'sm': '640px',
      'md': '768px',
      'lg': '1024px',
      'xl': '1280px',
      '2xl': '1440px', // 最大幅に合わせて調整
    },
    extend: {
      spacing: {
        'safe': 'max(0.75rem, env(safe-area-inset-left))',
      },
      inset: {
        'full': '100%',
      },
      fontSize: {
        // 文字サイズ定義（レスポンシブ拡大なしで運用）
        '2xs': ['10px', { lineHeight: '1.3' }], // マス内の補足（店舗名など）
        'xs': ['12px', { lineHeight: '1.4' }],
        'sm': ['14px', { lineHeight: '1.5' }],
        'base': ['16px', { lineHeight: '1.6' }],
        'lg': ['18px', { lineHeight: '1.4' }], // 少し控えめに
        'xl': ['20px', { lineHeight: '1.4' }],
        '2xl': ['24px', { lineHeight: '1.3' }],
      },
      colors: {
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        'status': {
          'success': '#16a34a',
          'warning': '#ea580c',
          'error': '#dc2626',
          'info': '#0284c7',
        },
        mypage: {
          primary: 'var(--mypage-primary)',
          'primary-hover': 'var(--mypage-primary-hover)',
          'primary-light': 'var(--mypage-primary-light)',
          accent: 'var(--mypage-accent)',
          background: 'var(--mypage-background)',
          detail: {
            primary: 'var(--mypage-detail-primary)',
            'primary-hover': 'var(--mypage-detail-primary-hover)',
            'primary-light': 'var(--mypage-detail-primary-light)',
          },
        },
        booking: {
          primary: 'var(--booking-primary)',
          accent: 'var(--booking-accent)',
          'accent-light': 'var(--booking-accent-light)',
          danger: 'var(--booking-danger)',
          warning: 'var(--booking-warning)',
          popular: 'var(--booking-popular)',
          confirmed: {
            bg: 'var(--booking-confirmed-bg)',
            text: 'var(--booking-confirmed-text)',
          },
          seat: {
            full: {
              bg: 'var(--booking-seat-full-bg)',
              text: 'var(--booking-seat-full-text)',
            },
            low: {
              bg: 'var(--booking-seat-low-bg)',
              text: 'var(--booking-seat-low-text)',
            },
          },
        },
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
      keyframes: {
        "accordion-down": {
          from: { height: "0" },
          to: { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: "0" },
        },
        // MMQトップの大きな作品画像（FeaturedHero）をゆっくり動かす
        "hero-zoom": {
          from: { transform: "scale(1) translate(0, 0)" },
          to: { transform: "scale(1.08) translate(-1.2%, -1%)" },
        },
        "hero-depth-front": {
          from: { transform: "scale(1.02) translateX(1.5%)" },
          to: { transform: "scale(1.06) translateX(-1.5%)" },
        },
        "hero-depth-back": {
          from: { transform: "scale(1.3) translateX(-5%)" },
          to: { transform: "scale(1.3) translateX(5%)" },
        },
        "hero-light-sweep": {
          "0%": { transform: "translateX(-60%) rotate(12deg)", opacity: "0" },
          "20%": { opacity: "1" },
          "80%": { opacity: "1" },
          "100%": { transform: "translateX(60%) rotate(12deg)", opacity: "0" },
        },
        "hero-float": {
          "0%": { transform: "translate3d(0, 0, 0)", opacity: "0" },
          "15%": { opacity: "var(--o, 0.8)" },
          "85%": { opacity: "var(--o, 0.8)" },
          "100%": { transform: "translate3d(var(--dx, 12px), -120px, 0)", opacity: "0" },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
        "hero-zoom": "hero-zoom 7s ease-out forwards",
        "hero-depth-front": "hero-depth-front 7s ease-in-out forwards",
        "hero-depth-back": "hero-depth-back 7s ease-in-out forwards",
        "hero-light-sweep": "hero-light-sweep 6s ease-in-out infinite",
        "hero-float": "hero-float var(--d, 6s) linear var(--delay, 0s) infinite",
      },
    },
  },
  plugins: [
    // 作品カードの幅で見た目を切り替える（card-narrow: カード幅 200px 未満。スマホの 2 列・残りわずかの 150px）
    function ({ addVariant }) {
      addVariant('card-narrow', '@container scenario-card (max-width: 199px)')
    },
  ],
}
