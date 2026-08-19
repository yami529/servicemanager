import { render, screen, fireEvent } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'
import { Button } from './button'

describe('Button Component', () => {
  it('renders correctly with default props', () => {
    render(<Button>Click me</Button>)
    const button = screen.getByRole('button', { name: /click me/i })
    expect(button).toBeInTheDocument()
    expect(button).toHaveClass('bg-primary')
  })

  it('renders with different variants', () => {
    render(<Button variant="destructive">Delete</Button>)
    const button = screen.getByRole('button', { name: /delete/i })
    expect(button).toHaveClass('bg-destructive')
  })

  it('handles click events', () => {
    const handleClick = vi.fn()
    render(<Button onClick={handleClick}>Click me</Button>)
    const button = screen.getByRole('button', { name: /click me/i })
    fireEvent.click(button)
    expect(handleClick).toHaveBeenCalledTimes(1)
  })

  it('is disabled when the disabled prop is passed', () => {
    render(<Button disabled>Disabled</Button>)
    const button = screen.getByRole('button', { name: /disabled/i })
    expect(button).toBeDisabled()
    expect(button).toHaveClass('disabled:opacity-50')
  })
})

import { FdhActionButton } from "./fdh-action-button"

describe("FdhActionButton hover states", () => {
  it("view variant has solid-fill hover class", () => {
    render(<FdhActionButton variant="view">View</FdhActionButton>)
    const btn = screen.getByRole("button")
    expect(btn.className).toContain("hover:bg-primary")
    expect(btn.className).toContain("hover:text-white")
    expect(btn.className).not.toContain("hover:bg-primary/5")
  })

  it("delete variant has solid red hover class", () => {
    render(<FdhActionButton variant="delete">Delete</FdhActionButton>)
    const btn = screen.getByRole("button")
    expect(btn.className).toContain("hover:bg-red-600")
    expect(btn.className).toContain("hover:text-white")
    expect(btn.className).not.toContain("hover:bg-red-600/5")
  })

  it("warning variant has solid orange hover class", () => {
    render(<FdhActionButton variant="warning">Warn</FdhActionButton>)
    const btn = screen.getByRole("button")
    expect(btn.className).toContain("hover:bg-fdh-orange")
    expect(btn.className).toContain("hover:text-white")
  })

  it("success variant has solid emerald hover class", () => {
    render(<FdhActionButton variant="success">OK</FdhActionButton>)
    const btn = screen.getByRole("button")
    expect(btn.className).toContain("hover:bg-emerald-600")
    expect(btn.className).toContain("hover:text-white")
  })

  it("cancel variant has solid slate hover class", () => {
    render(<FdhActionButton variant="cancel">Cancel</FdhActionButton>)
    const btn = screen.getByRole("button")
    expect(btn.className).toContain("hover:bg-slate-600")
    expect(btn.className).toContain("hover:text-white")
  })
})
