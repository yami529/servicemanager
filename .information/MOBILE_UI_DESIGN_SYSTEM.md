# FDH Mobile UI Design System
## Complete Reference for Backend Preview Implementation

**Date**: January 11, 2026
**Source**: `/subsystem/home/jimmykamanga/Documents/Play/fhdmobile/lib/dynamic/`
**Purpose**: Match backend preview UI to actual mobile app design

---

## 🎨 Design Philosophy

The mobile app uses a **glassmorphism** design system with:
- Backdrop blur effects
- Semi-transparent gradients
- Subtle borders with gradients
- Layered shadows for depth
- Full dark/light mode adaptation

---

## 📐 Color System

### Primary Brand Colors

```dart
// Light Mode Primary
primary: #154E9E (FDH Blue)
onPrimary: #FFFFFF

// Dark Mode Primary
primary: #ABC7FF (Light Blue)

// Gold/Accent (Button color)
appGold: #C8A13C (Solid gold - no gradient in mobile)
darkGold: #8B5A00 (Text color)
```

### Glassmorphism Colors

#### Light Mode
```dart
// Glass card background
gradient: [
  Colors.white @ 50% opacity,
  Colors.white @ 30% opacity
]

// Glass card border
Colors.white @ 60% opacity

// Input fields background
gradient: [
  Colors.white @ 80% opacity,
  Colors.white @ 60% opacity
]
```

#### Dark Mode
```dart
// Glass card background
gradient: [
  Colors.grey[900] @ 70% opacity,
  Colors.grey[800] @ 50% opacity
]

// Glass card border
Colors.white @ 30% opacity

// Input fields background
gradient: [
  Colors.white @ 5% opacity,
  Colors.white @ 2% opacity
]
```

### Shadows
```dart
// Primary shadow (colored)
{
  color: primary @ 10% opacity,
  blurRadius: 24px,
  offset: (0, 8px),
  spreadRadius: 0
}

// Secondary shadow (depth)
{
  color: black @ (dark: 30%, light: 5%),
  blurRadius: 40px,
  offset: (0, 16px),
  spreadRadius: -4px
}
```

---

## 🔤 Typography

### Font Family
- **Primary**: System default (Roboto/SF Pro)
- **Weight Scale**: 400 (normal), 500 (medium), 600 (semibold), 700 (bold)

### Font Sizes & Usage
```dart
// Headings
headlineMedium: 28px, weight: bold
titleLarge: 22px, weight: bold

// Body text
bodyLarge: 16px, weight: 400
bodyMedium: 14px, weight: 400

// Labels
labelLarge: 14px, weight: 500
labelMedium: 12px, weight: 500
labelSmall: 11px, weight: 500
```

### Text Colors
```dart
// Light Mode
primary text: #1C1B1C (almost black)
secondary text: Colors.grey[700]
hint text: Colors.grey[500]

// Dark Mode
primary text: #FFFFFF
secondary text: Colors.grey[300]
hint text: Colors.grey[500]
```

---

## 📦 Spacing Scale

```dart
const spacing = {
  xs:   4px,   // Between related items
  sm:   8px,   // Between form fields
  md:   16px,  // Between sections
  lg:   24px,  // Between major sections
  xl:   32px,  // Card padding
  xxl:  40px,  // Screen padding
}
```

---

## 🔘 Border Radius

```dart
const borderRadius = {
  sm:  8px,   // Small elements (chips, tags)
  md:  12px,  // Buttons, input fields
  lg:  16px,  // Cards (internal), buttons
  xl:  24px,  // Main cards (GlassCard default)
  xxl: 28px,  // Dialogs, modals
}
```

---

## 🎴 Component Specifications

### 1. GlassCard (Main Container)

```css
/* Container */
border-radius: 24px;
padding: 32px;
position: relative;

/* Outer gradient border */
background: linear-gradient(
  135deg,
  rgba(255, 255, 255, 0.6),
  rgba(255, 255, 255, 0.4)
);
border: 1.5px solid rgba(255, 255, 255, 0.6);

/* Box shadows */
box-shadow:
  0 8px 24px rgba(21, 78, 158, 0.1),
  0 16px 40px -4px rgba(0, 0, 0, 0.05);

/* Inner content with backdrop blur */
backdrop-filter: blur(10px);
background: linear-gradient(
  135deg,
  rgba(255, 255, 255, 0.5),
  rgba(255, 255, 255, 0.3)
);
```

**Dark Mode:**
```css
background: linear-gradient(
  135deg,
  rgba(33, 33, 33, 0.7),
  rgba(66, 66, 66, 0.5)
);
border: 1.5px solid rgba(255, 255, 255, 0.3);
```

### 2. Enhanced Input Field

```css
/* Container */
height: 64px;
padding: 8px 20px;
border-radius: 16px;
display: flex;
align-items: center;
gap: 16px;

/* Background */
background: linear-gradient(
  135deg,
  rgba(255, 255, 255, 0.8),
  rgba(255, 255, 255, 0.6)
);
border: 1.5px solid rgba(21, 78, 158, 0.2);

/* Shadow */
box-shadow: 0 4px 12px rgba(21, 78, 158, 0.1);

/* Icon container */
.icon-container {
  padding: 8px;
  border-radius: 8px;
  background: rgba(21, 78, 158, 0.1);
}

/* Input styles */
input {
  font-size: 16px;
  font-weight: 600;
  color: #8B5A00; /* darkGold */
  border: none;
  background: transparent;
}

input::placeholder {
  color: #9E9E9E;
  font-weight: 400;
}
```

**Dark Mode:**
```css
background: linear-gradient(
  135deg,
  rgba(255, 255, 255, 0.05),
  rgba(255, 255, 255, 0.02)
);
border: 1.5px solid rgba(255, 255, 255, 0.1);
```

### 3. Premium Button (Primary Action)

```css
/* Container */
width: 100%;
height: 64px;
border-radius: 16px;
background: #C8A13C; /* Solid gold, NO gradient */
border: none;
display: flex;
align-items: center;
justify-content: center;
gap: 12px;

/* Shadows */
box-shadow:
  0 8px 20px rgba(200, 161, 60, 0.4),
  0 16px 40px -4px rgba(200, 161, 60, 0.2);

/* Button content */
.button-content {
  display: flex;
  align-items: center;
  gap: 12px;
}

/* Icon container */
.icon-box {
  padding: 8px;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.2);
}

/* Text */
.button-text {
  font-size: 18px;
  font-weight: 700;
  color: #FFFFFF;
  letter-spacing: 0.5px;
}

/* Loading state */
.loading {
  display: flex;
  align-items: center;
  gap: 12px;
}

/* Disabled state */
.disabled {
  background: #9E9E9E;
  box-shadow: none;
}
```

### 4. Secondary Button (Outlined)

```css
height: 56px;
border-radius: 16px;
border: 1.5px solid #154E9E;
background: transparent;
padding: 16px 24px;

font-size: 16px;
font-weight: 600;
color: #154E9E;

/* Hover/Active */
&:hover {
  background: rgba(21, 78, 158, 0.05);
}
```

### 5. List Items / Tiles

```css
padding: 12px 16px;
border-radius: 16px;
background: rgba(0, 0, 0, 0.03);
border: 1px solid rgba(0, 0, 0, 0.05);
margin-bottom: 12px;

/* Dark mode */
background: rgba(255, 255, 255, 0.05);
border: 1px solid rgba(255, 255, 255, 0.1);
```

---

## 🎭 Animations & Transitions

### Standard Durations
```dart
fast:     150ms  // Hover states
normal:   300ms  // Fade in/out, opacity
slow:     500ms  // Slide transitions
```

### Easing Functions
```dart
default: cubic-bezier(0.4, 0.0, 0.2, 1)  // Standard
ease-out: cubic-bezier(0.0, 0.0, 0.2, 1) // Entering
ease-in: cubic-bezier(0.4, 0.0, 1, 1)    // Exiting
```

### Loading Spinner
```css
/* CircularProgressIndicator */
width: 24px;
height: 24px;
stroke-width: 3px;
color: #FFFFFF (in buttons) | #154E9E (standalone);
```

---

## 📱 Workflow Step Components

### Form Step
```dart
Container {
  padding: 16px;

  // Form fields rendered using EnhancedInputField pattern
  // Field types: text, number, date, dropdown, phone, email, password, OTP

  // Submit button (64px height)
  PremiumButton with custom submitButtonText
}
```

### Confirmation Step
```dart
Container {
  // Message box
  Container {
    padding: 16px;
    border-radius: 12px;
    background: surfaceContainerHighest;

    Text {
      fontSize: 14px;
      lineHeight: 1.5;
    }
  }

  // Checkbox
  Row {
    Checkbox + "I confirm and want to proceed"
  }

  // Action buttons (side by side)
  Row {
    OutlinedButton { declineLabel }
    FilledButton { confirmLabel }
  }
}
```

### Display/Info Step
```dart
Container {
  // Content box
  Container {
    padding: 16px;
    border-radius: 12px;
    background: rgba(primary, 0.05);

    Text { content }
  }

  // Continue button
  PremiumButton { "Continue" }
}
```

---

## 🎯 Implementation Checklist for Backend Preview

### Phase 1: Core Styling
- [ ] Add CSS glassmorphism utilities
- [ ] Implement backdrop-filter support
- [ ] Add dark mode toggle and detection
- [ ] Create color CSS variables
- [ ] Add shadow utilities

### Phase 2: Component Updates
- [ ] Update phone frame styling
- [ ] Implement GlassCard component
- [ ] Style input fields with icon containers
- [ ] Update button styles (solid gold, no gradient)
- [ ] Add loading states

### Phase 3: Workflow Steps
- [ ] Update FORM step rendering
- [ ] Update CONFIRMATION step layout
- [ ] Update DISPLAY step styling
- [ ] Add proper spacing
- [ ] Match typography exactly

### Phase 4: Polish
- [ ] Add smooth transitions
- [ ] Test dark mode
- [ ] Verify responsive behavior
- [ ] Match shadow depths
- [ ] Verify color accuracy

---

## 🔧 CSS Variables Template

```css
:root {
  /* Colors */
  --fdh-blue: #154E9E;
  --fdh-gold: #C8A13C;
  --fdh-dark-gold: #8B5A00;

  /* Glassmorphism */
  --glass-bg-start: rgba(255, 255, 255, 0.5);
  --glass-bg-end: rgba(255, 255, 255, 0.3);
  --glass-border: rgba(255, 255, 255, 0.6);
  --glass-blur: 10px;

  /* Shadows */
  --shadow-primary: 0 8px 24px rgba(21, 78, 158, 0.1);
  --shadow-secondary: 0 16px 40px -4px rgba(0, 0, 0, 0.05);

  /* Spacing */
  --spacing-xs: 4px;
  --spacing-sm: 8px;
  --spacing-md: 16px;
  --spacing-lg: 24px;
  --spacing-xl: 32px;

  /* Border Radius */
  --radius-sm: 8px;
  --radius-md: 12px;
  --radius-lg: 16px;
  --radius-xl: 24px;
}

.dark {
  --glass-bg-start: rgba(33, 33, 33, 0.7);
  --glass-bg-end: rgba(66, 66, 66, 0.5);
  --glass-border: rgba(255, 255, 255, 0.3);
  --shadow-secondary: 0 16px 40px -4px rgba(0, 0, 0, 0.3);
}
```

---

## 📸 Reference Screenshots

Key screens to reference:
1. `lib/dynamic/pages/auth/dynamic_login_page.dart` - GlassCard + inputs
2. `lib/dynamic/pages/workflows/workflow_runner_screen.dart` - Workflow execution
3. `lib/dynamic/components/buttons/dynamic_quick_button.dart` - Button styling

---

## 🚀 Next Steps

1. Create CSS utilities for glassmorphism
2. Update PhoneFrame component with exact dimensions
3. Replace current button/input styles with mobile-matching versions
4. Add backdrop-filter polyfill for Firefox
5. Test on actual mobile devices

**Goal**: Backend preview should be pixel-perfect match to mobile app UI
