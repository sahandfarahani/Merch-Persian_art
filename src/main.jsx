import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import "../styles.css";



      const fallbackImage = "data:image/svg+xml;charset=UTF-8," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="720" height="840"><rect width="100%" height="100%" fill="#e6e8df"/><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" font-family="Arial" font-size="28" fill="#687268">Persian Fine Arts</text></svg>');
      const countries = ["US", "UK", "Spain", "Italy", "Japan", "France", "Germany"];
      const marketplaceNames = { com: "US", "co.uk": "UK", de: "Germany", fr: "France", it: "Italy", es: "Spain", "co.jp": "Japan" };
      const apiUrl = (import.meta.env.VITE_API_URL || "/api").replace(/\/$/, "");

      function App() {
        const [activeCategory, setActiveCategory] = useState("Everything");
        const [activeMarketplace, setActiveMarketplace] = useState("Everything");
        const [shippingCountry, setShippingCountry] = useState("US");
        const [search, setSearch] = useState("");
        const [bag, setBag] = useState({});
        const [bagOpen, setBagOpen] = useState(false);
        const [toast, setToast] = useState("");
        const [products, setProducts] = useState([]);
        const [designs, setDesigns] = useState([]);
        const [loading, setLoading] = useState(true);
        const [apiError, setApiError] = useState("");

        useEffect(() => {
          let cancelled = false;
          async function loadCatalog() {
            setLoading(true);
            setApiError("");
            try {
              const params = new URLSearchParams({ limit: "100", offset: "0" });
              if (search) params.set("search", search);
              if (activeCategory !== "Everything") params.set("product_type", activeCategory);
              if (activeMarketplace !== "Everything") params.set("marketplace", activeMarketplace);
              const [productResponse, designResponse] = await Promise.all([
                fetch(`${apiUrl}/products?${params}`),
                fetch(`${apiUrl}/designs`)
              ]);
              if (!productResponse.ok || !designResponse.ok) throw new Error("Catalog unavailable");
              const [productData, designData] = await Promise.all([productResponse.json(), designResponse.json()]);
              if (!cancelled) {
                setProducts(productData.products || []);
                setDesigns((designData || []).filter((design) => design.public_product_count > 0));
              }
            } catch (error) {
              if (!cancelled) setApiError("We couldn't connect to the catalog. Please try again shortly.");
            } finally {
              if (!cancelled) setLoading(false);
            }
          }
          loadCatalog();
          return () => { cancelled = true; };
        }, [search, activeCategory, activeMarketplace]);

        const categories = useMemo(() => ["Everything", ...Array.from(new Set(products.map((product) => product.product_type).filter(Boolean)))], [products]);
        const marketplaces = ["Everything", "com", "co.uk", "de", "fr", "it", "es", "co.jp"];

        const bagCount = Object.values(bag).reduce((total, count) => total + count, 0);
        const bagItems = Object.entries(bag)
          .map(([id, quantity]) => ({ product: products.find((item) => String(item.id) === String(id)), quantity }))
          .filter((item) => item.product);
        const subtotal = bagItems.reduce((total, item) => total + Number(item.product.price || 0) * item.quantity, 0);

        function addToBag(product) {
          setBag((current) => ({ ...current, [product.id]: (current[product.id] || 0) + 1 }));
          setToast(`${product.title} added to your bag`);
          window.setTimeout(() => setToast(""), 2200);
        }

        function updateQuantity(productId, delta) {
          setBag((current) => {
            const next = { ...current };
            const quantity = (next[productId] || 0) + delta;
            if (quantity <= 0) delete next[productId];
            else next[productId] = quantity;
            return next;
          });
        }

        return (
          <>
            <div className="announcement">A little treat: free shipping on orders over $75 <span aria-hidden="true">✳</span></div>
            <header className="site-header">
              <a className="wordmark" href="#top" aria-label="Good Form Studio home">good form<span>®</span></a>
              <nav className="main-nav" aria-label="Main navigation">
                <a href="#shop">Shop all</a>
                <a href="#story">Our thing</a>
              </nav>
              <div className="header-actions">
                <label className="country-picker"><span>Ship From Amazon to</span><select aria-label="Shipping country" value={shippingCountry} onChange={(event) => setShippingCountry(event.target.value)}>{countries.map((countryName) => <option key={countryName} value={countryName}>{countryName}</option>)}</select></label>
                <button className="bag-trigger" onClick={() => setBagOpen(true)} aria-label={`Open shopping bag, ${bagCount} items`}>
                  Bag <span className="bag-count">{bagCount}</span>
                </button>
              </div>
            </header>

            <main id="top">
              <section className="hero" aria-labelledby="hero-title">
                <div className="hero-scrim"></div>
                <div className="hero-copy">
                  <p className="eyebrow"><span></span> ELEGANT STYLE, GOOD FEELING</p>
                  <h1 id="hero-title"><span className="hero-title-desktop">Welcome to<br />Persian Fine<br />Arts Store</span><span className="hero-title-mobile">Welcome to<br />Persian<br />Fine Arts<br />Store</span></h1>
                  <p className="hero-subtitle">A Little Piece of Iran, Wherever You Are.</p>
                  <a className="hero-cta" href="#shop"> Wear Your Roots. Carry Your Culture. <span aria-hidden="true">↘</span></a>
                </div>
                <div className="hero-note"><span>01 / 04</span><span>Made for your kind of day</span></div>
                <div className="hero-sticker" aria-hidden="true">PERSIAN<br />FINE<br />ARTS<br /></div>
              </section>

              <section className="shop-section" id="shop">
                <div className="section-heading">
                  <div>
                    <p className="eyebrow ink-eyebrow"><span></span> THE GOOD STUFF</p>
                    <h2>Small things.<br className="mobile-break" /> Big mood.</h2>
                  </div>
                  <label className="search-box">
                    <span className="sr-only">Search products</span>
                    <span className="search-mark" aria-hidden="true">⌕</span>
                    <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Find your thing" />
                    {search && <button className="clear-search" onClick={() => setSearch("")} aria-label="Clear search">×</button>}
                  </label>
                </div>

                <div className="shop-controls">
                  <div className="category-list" role="group" aria-label="Filter by category">
                    {categories.map((category) => (
                      <button key={category} className={`category-button ${activeCategory === category ? "is-active" : ""}`} onClick={() => setActiveCategory(category)} aria-pressed={activeCategory === category}>{category}</button>
                    ))}
                  </div>
                  <label className="marketplace-filter">
                    <span className="sr-only">Filter by marketplace</span>
                    <select value={activeMarketplace} onChange={(event) => setActiveMarketplace(event.target.value)}>
                      {marketplaces.map((marketplace) => <option key={marketplace} value={marketplace}>{marketplace === "Everything" ? "All markets" : (marketplaceNames[marketplace] || marketplace)}</option>)}
                    </select>
                  </label>
                  <span className="product-count">{loading ? "Loading..." : `${products.length} good things`}</span>
                </div>

                {apiError ? (
                  <div className="empty-results"><span aria-hidden="true">✳</span><p>{apiError}</p><button onClick={() => setSearch(search + " ")}>Try again</button></div>
                ) : loading ? (
                  <div className="empty-results"><p>Loading the catalog…</p></div>
                ) : products.length > 0 ? (
                  <div className="product-grid">
                    {products.map((product, index) => (
                      <article className="product" key={product.id} style={{ "--stagger": `${index * 55}ms` }}>
                        <div className="product-image-wrap">
                          {product.amazon_url ? (
                            <a href={product.amazon_url} target="_blank" rel="noopener noreferrer" aria-label={`View ${product.title} on Amazon`}>
                              <img src={product.product_image_url || fallbackImage} alt={product.title} loading="lazy" onError={(event) => { event.currentTarget.onerror = null; event.currentTarget.src = fallbackImage; }} />
                            </a>
                          ) : (
                            <img src={product.product_image_url || fallbackImage} alt={product.title} loading="lazy" onError={(event) => { event.currentTarget.onerror = null; event.currentTarget.src = fallbackImage; }} />
                          )}
                          <span className="product-label">{marketplaceNames[product.marketplace] || product.marketplace}</span>
                          <button className="quick-add" onClick={() => addToBag(product)} aria-label={`Add ${product.title} to bag`}><span aria-hidden="true">+</span> Add to bag</button>
                        </div>
                        <div className="product-info">
                          <div><h3>{product.title}</h3><p>{product.brand}{product.product_type ? ` · ${product.product_type}` : ""}</p></div>
                          <span className="product-price">{product.currency ? `${product.currency} ` : ""}{product.price != null ? Number(product.price).toFixed(2) : "See link"}</span>
                        </div>
                      </article>
                    ))}
                  </div>
                ) : (
                  <div className="empty-results"><span aria-hidden="true">✳</span><p>No good things found. Try another search.</p><button onClick={() => { setSearch(""); setActiveCategory("Everything"); setActiveMarketplace("Everything"); }}>Show everything</button></div>
                )}
              </section>

              <section className="story-section" id="story">
                <div className="story-photo"><img src="./persian.png" alt="Persian cultural artwork" loading="lazy" /></div>
                <div className="story-copy">
                  <p className="eyebrow"><span></span> A NOTE FROM US</p>
                  <h2>Good stuff<br />for real life.</h2>
                  <p>We make the things you reach for on repeat. Easy to wear, a joy to give, and always a little bit yours.</p>
                  <a href="#shop">Get to know the collection <span aria-hidden="true">↗</span></a>
                  <span className="story-doodle" lang="fa" dir="rtl">چو ایران نباشد تن من مباد</span>
                </div>
              </section>

              <section className="promise-strip" aria-label="Store promises">
                <p>Made for <b>your kind</b> of day.</p><span>Original designs</span><span>Printed just for you</span><span>A little joy in every order</span>
              </section>
            </main>

            <footer className="site-footer">
              <a className="wordmark footer-mark" href="#top">good form<span>®</span></a>
              <p>Feel good. Wear often.</p>
              <span>© 2025 Good Form Studio</span>
            </footer>

            {bagOpen && <div className="drawer-backdrop" onClick={() => setBagOpen(false)}>
              <aside className="bag-drawer" role="dialog" aria-modal="true" aria-labelledby="bag-title" onClick={(event) => event.stopPropagation()}>
                <div className="drawer-heading"><div><p className="eyebrow ink-eyebrow"><span></span> YOUR PICKS</p><h2 id="bag-title">Your bag <span>({bagCount})</span></h2></div><button className="drawer-close" onClick={() => setBagOpen(false)} aria-label="Close bag">×</button></div>
                {bagItems.length ? <>
                  <div className="bag-items">{bagItems.map(({ product, quantity }) => <div className="bag-item" key={product.id}>
                    <img src={product.product_image_url || fallbackImage} alt="" onError={(event) => { event.currentTarget.onerror = null; event.currentTarget.src = fallbackImage; }} />
                    <div className="bag-item-info"><h3>{product.title}</h3><p>{product.brand}</p><div className="quantity-control"><button onClick={() => updateQuantity(product.id, -1)} aria-label={`Remove one ${product.title}`}>−</button><span>{quantity}</span><button onClick={() => updateQuantity(product.id, 1)} aria-label={`Add one ${product.title}`}>+</button></div></div>
                    <strong>{product.currency ? `${product.currency} ` : ""}{(Number(product.price || 0) * quantity).toFixed(2)}</strong>
                  </div>)}</div>
                  <div className="drawer-bottom"><p className="shipping-note">{subtotal >= 75 ? "You've got free shipping. Nice." : `You're $${75 - subtotal} away from free shipping.`}</p><div className="subtotal"><span>Subtotal</span><strong>${subtotal}</strong></div><button className="checkout-button" onClick={() => setToast("Checkout is ready to connect to your store platform.")}>Continue to checkout <span aria-hidden="true">↗</span></button><button className="keep-shopping" onClick={() => setBagOpen(false)}>Keep looking</button></div>
                </> : <div className="empty-bag"><span aria-hidden="true">✳</span><h3>Room for a good thing.</h3><p>Your bag is taking a little breather.</p><button className="checkout-button" onClick={() => { setBagOpen(false); document.getElementById("shop").scrollIntoView({ behavior: "smooth" }); }}>Find your good thing <span aria-hidden="true">↘</span></button></div>}
              </aside>
            </div>}
            {toast && <div className="toast" role="status">{toast}</div>}
          </>
        );
      }

      createRoot(document.getElementById("root")).render(<App />);
