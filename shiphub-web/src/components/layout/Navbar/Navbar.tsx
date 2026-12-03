import { useEffect, useRef, useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import manageIcon from '../../assets/gear.svg'
import styles from "./Navbar.module.css";

const MANAGE_ITEMS = [
  {
    href: "/orders",
    title: "Orders",
    description: "Add and Manage Orders.",
  },
  {
    href: "/seller",
    title: "Sellers",
    description: "Manage sellers and hubs.",
  },
  {
    href: "/integration",
    title: "Integrations",
    description: "Connect AWS SQS, webhooks, and API keys.",
  },
];

export default function Navbar() {
  const [isOpen, setIsOpen] = useState(false);
  const navRef = useRef<HTMLElement>(null);

  const { pathname } = useLocation();

  // Close the panel on outside click or Escape
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
		if (navRef.current && !navRef.current.contains(e.target as Node)) {
			setIsOpen(false);
		}
    };
    const handleEscape = (e: KeyboardEvent) => {
      	if (e.key === "Escape") setIsOpen(false);
    };

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
		document.removeEventListener("mousedown", handleClickOutside);
		document.removeEventListener("keydown", handleEscape);
    };
  }, []);

  return (
    <header ref={navRef} className={styles.navbarHeader}>
      <nav className={styles.navbar}>
        <NavLink to="/" className={styles.logo}>
          Shiphub
        </NavLink>

        <div className={styles.actions}>
          <button
            type="button"
            aria-label="Manage"
            aria-expanded={isOpen}
            onClick={() => setIsOpen((prev) => !prev)}
            className={`${styles.manageBtn} ${isOpen ? styles.open : ""}`}
          >
            {/* <img src={manageIcon} alt="" width="20" height="20" /> */}
        <svg
          xmlns="http://w3.org"
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
          </button>
        </div>
      </nav>

      <div className={`${styles.extension} ${isOpen ? styles.open : ""}`}>
        <div className={styles.extensionInner}>
          <div className={styles.extensionContent}>
            <div className={styles.grid}>
				{MANAGE_ITEMS.map(({ href, title, description }) => (
					<NavLink 
						key={href} 
						to={href} 
						onClick={()=> setIsOpen(false)}
						className={`
							${styles.card}
							${pathname.startsWith(href) ? styles.active : ''}
						`}
					>
					<h4 className={styles.cardTitle}>{title}</h4>
					<p className={styles.cardText}>{description}</p>
					</NavLink>
				))}
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}