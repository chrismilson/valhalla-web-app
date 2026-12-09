import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MarkerIcon, MarkerDot } from './marker-icon';

describe('MarkerIcon', () => {
  it('should render without crashing', () => {
    expect(() => render(<MarkerIcon />)).not.toThrow();
  });

  it('should render svg marker', () => {
    const { container } = render(<MarkerIcon />);

    const svg = container.querySelector('svg');
    expect(svg).toBeInTheDocument();
  });

  it('should have correct svg dimensions', () => {
    const { container } = render(<MarkerIcon />);

    const svg = container.querySelector('svg');
    expect(svg).toHaveAttribute('width', '35');
    expect(svg).toHaveAttribute('height', '45');
  });

  it('should render aria-label with number', () => {
    render(<MarkerIcon number="1" />);

    expect(screen.getByLabelText('Map marker 1')).toBeInTheDocument();
  });

  it('should render generic aria-label when no number is provided', () => {
    render(<MarkerIcon />);

    expect(screen.getByLabelText('Map marker')).toBeInTheDocument();
  });

  it('should display number when provided', () => {
    render(<MarkerIcon number="5" />);

    expect(screen.getByText('5')).toBeInTheDocument();
  });

  it('should not display number when not provided', () => {
    const { container } = render(<MarkerIcon />);

    const numberDiv = container.querySelector('.absolute');
    expect(numberDiv).not.toBeInTheDocument();
  });

  describe('color variants', () => {
    it('should apply green color class by default', () => {
      const { container } = render(<MarkerIcon />);

      const wrapper = container.firstChild;
      expect(wrapper).toHaveClass('[&_path]:fill-[#28a745]');
    });

    it('should apply green color class when color is green', () => {
      const { container } = render(<MarkerIcon color="green" />);

      const wrapper = container.firstChild;
      expect(wrapper).toHaveClass('[&_path]:fill-[#28a745]');
    });

    it('should apply purple color class when color is purple', () => {
      const { container } = render(<MarkerIcon color="purple" />);

      const wrapper = container.firstChild;
      expect(wrapper).toHaveClass('[&_path]:fill-[#6f42c1]');
    });

    it('should apply blue color class when color is blue', () => {
      const { container } = render(<MarkerIcon color="blue" />);

      const wrapper = container.firstChild;
      expect(wrapper).toHaveClass('[&_path]:fill-[#007bff]');
    });

    it('should apply red color class when color is red', () => {
      const { container } = render(<MarkerIcon color="red" />);

      const wrapper = container.firstChild;
      expect(wrapper).toHaveClass('[&_path]:fill-[#dc3545]');
    });

    it('should apply grey color class when color is grey', () => {
      const { container } = render(<MarkerIcon color="grey" />);

      const wrapper = container.firstChild;
      expect(wrapper).toHaveClass('[&_path]:fill-[#6c757d]');
    });

    it('should apply orange color class when color is orange', () => {
      const { container } = render(<MarkerIcon color="orange" />);

      const wrapper = container.firstChild;
      expect(wrapper).toHaveClass('[&_path]:fill-[#fd7e14]');
    });

    it('should apply teal color class when color is teal', () => {
      const { container } = render(<MarkerIcon color="teal" />);

      const wrapper = container.firstChild;
      expect(wrapper).toHaveClass('[&_path]:fill-[#20c997]');
    });

    it('should apply pink color class when color is pink', () => {
      const { container } = render(<MarkerIcon color="pink" />);

      const wrapper = container.firstChild;
      expect(wrapper).toHaveClass('[&_path]:fill-[#e83e8c]');
    });
  });

  it('should apply custom className', () => {
    const { container } = render(<MarkerIcon className="custom-class" />);

    const wrapper = container.firstChild;
    expect(wrapper).toHaveClass('custom-class');
  });

  describe('variant', () => {
    it('should apply no extra classes for the solid variant by default', () => {
      const { container } = render(<MarkerIcon />);

      const wrapper = container.firstChild;
      expect(wrapper).not.toHaveClass('opacity-60');
      expect(wrapper).not.toHaveClass('scale-75');
    });

    it('should render candidate markers smaller and semi-transparent', () => {
      const { container } = render(<MarkerIcon variant="candidate" />);

      const wrapper = container.firstChild;
      expect(wrapper).toHaveClass('opacity-60');
      expect(wrapper).toHaveClass('scale-75');
      expect(wrapper).toHaveClass('origin-bottom');
    });
  });

  it('should have base classes for sizing', () => {
    const { container } = render(<MarkerIcon />);

    const wrapper = container.firstChild;
    expect(wrapper).toHaveClass('w-[35px]');
    expect(wrapper).toHaveClass('h-[45px]');
  });

  it('should have cursor-pointer class', () => {
    const { container } = render(<MarkerIcon />);

    const wrapper = container.firstChild;
    expect(wrapper).toHaveClass('cursor-pointer');
  });
});

describe('MarkerDot', () => {
  it('should render without crashing', () => {
    expect(() => render(<MarkerDot />)).not.toThrow();
  });

  it('should render a solid dot inside a wider translucent halo', () => {
    const { container } = render(<MarkerDot />);

    const circles = container.querySelectorAll('circle');
    expect(circles).toHaveLength(2);
    // Halo: bigger and translucent; dot: small and solid.
    expect(circles[0]).toHaveAttribute('r', '16');
    expect(circles[0]).toHaveAttribute('opacity', '0.3');
    expect(circles[1]).toHaveAttribute('r', '6.5');
    expect(circles[1]).not.toHaveAttribute('opacity');
  });

  it('should apply the color fill to the svg so both circles inherit it', () => {
    const { container } = render(<MarkerDot color="blue" />);

    const svg = container.querySelector('svg');
    expect(svg).toHaveClass('fill-[#007bff]');
  });

  it.each([
    ['green', '#28a745'],
    ['purple', '#6f42c1'],
    ['blue', '#007bff'],
    ['red', '#dc3545'],
    ['grey', '#6c757d'],
    ['orange', '#fd7e14'],
    ['teal', '#20c997'],
    ['pink', '#e83e8c'],
  ] as const)('should support the %s color', (color, hex) => {
    const { container } = render(<MarkerDot color={color} />);

    expect(container.querySelector('svg')).toHaveClass(`fill-[${hex}]`);
  });

  it('should set the hover tooltip from the title', () => {
    render(<MarkerDot title="You · 5 minutes ago" />);

    const dot = screen.getByTestId('marker-dot');
    expect(dot).toHaveAttribute('title', 'You · 5 minutes ago');
    // The title doubles as the accessible name.
    expect(screen.getByLabelText('You · 5 minutes ago')).toBe(dot);
  });

  it('should fall back to a generic aria-label without a title', () => {
    render(<MarkerDot />);

    expect(screen.getByLabelText('Map marker')).toBeInTheDocument();
  });

  it('should carry no annotation', () => {
    const { container } = render(<MarkerDot />);

    const dot = screen.getByTestId('marker-dot');
    expect(dot.textContent).toBe('');
    expect(container.querySelector('.absolute')).not.toBeInTheDocument();
  });

  it('should have cursor-pointer class', () => {
    const { container } = render(<MarkerDot />);

    expect(container.firstChild).toHaveClass('cursor-pointer');
  });
});
