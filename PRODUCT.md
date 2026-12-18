# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
A single owner (Brazilian, pt-BR) managing personal finances and lending their credit cards to other people (family, friends) who buy shared or individual items. The people who owe money never open the app; they only receive a charge message (WhatsApp).

- **Phone, on the street:** register a quick expense, photograph a store receipt (cupom) right after a purchase. One hand, often in a hurry, outdoors light.
- **PC, at home:** import the card invoice (PDF, photo, CSV, OFX), assign each purchase to people, split receipt items, send charges, sync the phone's changes.

## Product Purpose
Personal wallet (income, bills to pay, card invoices) whose distinctive job is **charging people for what they bought on the owner's cards**, down to individual receipt items (e.g. the lunch items in a supermarket receipt split among several people). Success: at invoice time the owner knows exactly who owes what, item by item, and sends a clear charge in seconds.

## Positioning
Invoice-line and receipt-line splitting tied to the owner's own card invoices, offline, private, no account or server: data lives encrypted on the owner's devices and syncs by file.

## Operating Context
- Brazilian card invoices (faturas) in PDF/CSV/OFX; cupom fiscal photos; NF-e/NFC-e XML or DANFE PDF.
- Charges go out via WhatsApp; payments usually arrive by PIX, often partial.
- Sync ritual: export file on one device → send (WhatsApp/cable/Drive) → import and merge on the other.
- Runs from `index.html` on Windows/Linux PCs (file://) and as an installed PWA on the phone (GitHub Pages).

## Capabilities and Constraints
- Static HTML/CSS/vanilla JS, no build step, no backend; must keep working from file://.
- Data encrypted at rest (AES-GCM, password via PBKDF2); no password recovery.
- OCR (Tesseract.js) and PDF reading (pdf.js) load from CDN on first use.
- Money in BRL, dates dd/mm/aaaa, all UI copy in pt-BR.
- Splits are equal among selected people; un-itemized remainder goes to chosen people.

## Brand Commitments
Name: **Carteira**. Existing teal brand color (#0f766e) and wallet icon (`icons/icon.svg`). Personality: balanced, precise and calm with numbers, with touches of lightness in splitting and charging (asking friends for money shouldn't feel heavy).

## Evidence on Hand
No real user data, screenshots or testimonials; test fixtures only. Do not fabricate figures or claims.

## Product Principles
1. Numbers first: amounts, who owes what and what is overdue are readable at a glance.
2. Capture fast on the phone, organize calmly on the PC.
3. Always let the owner confirm machine-read data (OCR/PDF) before it counts.
4. Private by default: nothing leaves the device unencrypted.
5. Charging is friendly: clear, itemized, never accusatory.

## Accessibility & Inclusion
WCAG AA contrast and touch targets ≥ 44px; outdoor phone use; respect reduced motion.
