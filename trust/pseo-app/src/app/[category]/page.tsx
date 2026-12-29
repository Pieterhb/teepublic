import { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { 
  categories, 
  getCategoryBySlug, 
  getProductsForCategory, 
  getRelatedCategoriesForCategory 
} from '@/lib/data';
import ProductGrid from '@/components/ProductGrid';

interface Props {
  params: Promise<{ category: string }>;
}

export async function generateStaticParams() {
  return categories.map((category) => ({
    category: category.slug,
  }));
}

// Helper: generate a genuinely distinct, collection-accurate editorial description for top categories
function getCategoryDescription(slug: string, title: string, count: number): string {
  const descriptions: Record<string, string> = {
    'everyday-shirts': `Browse all ${count.toLocaleString()} shirt designs in the Black Panther Store catalog — spanning minimalist graphics, algorithmic math art, vintage South African pulp covers, astronomy badges, and bold everyday statements made to order via TeePublic.`,
    'minimalist-shirts': `Explore ${count.toLocaleString()} minimalist shirt designs built around clean line work, balanced negative space, and restrained palettes. Ideal if you prefer subtle artwork that reads sharply on tees, hoodies, and crewnecks without loud clutter.`,
    'retro-vintage-shirts': `Discover ${count.toLocaleString()} retro and vintage-inspired graphics, including nostalgic typography, distressed emblems, and classic 1980s book-cover artwork like the Afrikaans Die Swart Luiperd series.`,
    'animals-shirts': `Shop ${count.toLocaleString()} animal-themed apparel designs — from wildcats and big-game silhouettes to glowing-edge wildlife studies and minimalist creature line art.`,
    'boyfriend-gifts': `Pick from ${count.toLocaleString()} graphic designs suited for boyfriends who love science, space exploration, engineering, wildlife, retro pop culture, or sharp minimalist tees.`,
    'husband-gifts': `Browse ${count.toLocaleString()} thoughtful apparel ideas for husbands, covering hobbies, classic cars, astronomy, sports, technical humor, and understated everyday graphics.`,
    'minimalist-animals-shirts': `View ${count.toLocaleString()} minimalist animal designs featuring crisp silhouettes, geometric accents, and simple visual storytelling — understated wildlife wear built for daily rotation.`,
    'black-panther-t-shirt': `The signature Black Panther Store collection: ${count.toLocaleString()} original panther-themed designs, glowing-edge visual art, and archival Die Swart Luiperd cover illustrations curated in one place.`,
    'hobbies-shirts': `Find shirts built around real pastimes in this ${count.toLocaleString()}-design collection — from chess, fishing, and cycling to photography, woodworking, and weekend adventures.`,
    'astronomy-shirts': `Reach for the stars with ${count.toLocaleString()} astronomy and space-themed designs featuring galaxies, planetary art, deep-space motifs, and classic mission-style badges.`,
    'dad-gifts': `Explore ${count.toLocaleString()} dependable gift designs for dads — practical graphic tees and hoodies spanning outdoor hobbies, engineering, history, sports, and dry humor.`,
    'art-shirts': `A gallery of ${count.toLocaleString()} expressive graphic pieces, highlighting high-contrast glowing-edge compositions, algorithmic wireframes, and bold digital illustration printed on soft cotton blends.`,
    'typography-shirts': `Words that carry weight: browse ${count.toLocaleString()} typography-focused designs pairing single-word statements, clean serif/sans layouts, and retro lettering with wearable simplicity.`,
    'animals-gifts-for-boyfriend': `Combine wildlife style and easy gifting with ${count.toLocaleString()} animal graphics picked for boyfriends — spanning fierce predators, subtle silhouettes, and outdoor-ready prints.`,
    'everyday-gifts': `Not sure where to start? This ${count.toLocaleString()}-design gift hub pulls together versatile apparel across minimalist art, science, retro covers, and hobby niches for any occasion.`,
    'minimalist-astronomy-shirts': `Clean cosmic visuals in ${count.toLocaleString()} minimalist astronomy designs — pared-back orbital lines, star maps, and subtle space symbols for understated stargazers.`,
    'engineer-shirts': `Built for problem-solvers: ${count.toLocaleString()} engineering and technical designs including circuit-inspired art, math wireframes, and understated maker humor.`,
    'retro-vintage-hobbies-shirts': `Throwback prints for classic pastimes — ${count.toLocaleString()} retro hobby designs blending aged textures, badge layouts, and nostalgic flair with everyday comfort.`,
    'western-shirts': `Step into frontier style with ${count.toLocaleString()} western-inspired graphic tees featuring desert silhouettes, outlaw typography, and classic Americana visual motifs.`,
    'girlfriend-gifts': `Browse ${count.toLocaleString()} artistic apparel designs suited for girlfriends — from clean botanical and minimalist animal art to dreamy galaxy prints and retro illustrations.`,
    'sports-shirts': `Bring game-day energy to casual wear with ${count.toLocaleString()} sports-themed graphics spanning dynamic thermal-style action prints, South African rugby pride, and classic athletic motifs.`,
    'science-shirts': `Celebrate curiosity across ${count.toLocaleString()} science designs covering physics, chemistry, spaceflight, and real mathematical plots — including custom Fast Fourier Transform (FFT) wireframe art.`,
    'funny-text-shirts': `Lighten the mood with ${count.toLocaleString()} witty text-based tees — deadpan one-liners, clever observations, and readable punchlines designed to spark a grin.`,
    'black-panther-shirts': `Show off ${count.toLocaleString()} Black Panther shirts uniting fierce feline artwork, high-contrast edge-lit graphics, and heritage pulp-novel cover designs exclusive to this store.`,
    'math-shirts': `Explore ${count.toLocaleString()} math-inspired apparel pieces, featuring epicyclic Fourier Transform (FFT) silhouettes, blueprint-style curves, and crisp geometric artwork created with real algorithms.`,
  };
  return descriptions[slug] ?? `Shop ${count.toLocaleString()} curated ${title.toLowerCase()} designs in the Black Panther Store catalog. Each graphic is printed to order on tees, hoodies, and apparel via TeePublic.`;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { category: slug } = await params;
  const category = getCategoryBySlug(slug);
  
  if (!category) return {};

  const categoryProducts = getProductsForCategory(category.slug);
  const featuredImage = categoryProducts[0]?.image_url || 'https://blackpantherstore.co.za/logo.png';
  const isIndexable = categoryProducts.length >= 15;
  const metaDesc = getCategoryDescription(category.slug, category.title, categoryProducts.length);

  return {
    title: `Best ${category.title} — Unique Designs & Apparel`,
    description: metaDesc,
    alternates: {
      canonical: `https://blackpantherstore.co.za/${category.slug}`,
    },
    robots: {
      index: isIndexable,
      follow: true,
      googleBot: {
        index: isIndexable,
        follow: true,
        'max-image-preview': 'large',
        'max-snippet': -1,
      },
    },
    openGraph: {
      title: `Best ${category.title} | Black Panther Store`,
      description: metaDesc,
      url: `https://blackpantherstore.co.za/${category.slug}`,
      type: 'website',
      images: [
        {
          url: featuredImage,
          width: 512,
          height: 512,
          alt: `${category.title} designs`,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title: `Best ${category.title} | Black Panther Store`,
      description: `Browse ${category.productIds.length}+ unique ${category.title.toLowerCase()} designs.`,
      images: [featuredImage],
    },
  };
}

export default async function CategoryPage({ params }: Props) {
  const { category: slug } = await params;
  const category = getCategoryBySlug(slug);

  if (!category) {
    notFound();
  }

  const products = getProductsForCategory(category.slug);

  // Guard: if category has no products, return a hard 404 rather than an
  // empty page that Google treats as a soft 404.
  if (products.length === 0) {
    notFound();
  }

  // To keep HTML payloads well under 500 KB and prevent bot truncation on large categories,
  // render the top 60 curated designs in the static grid.
  const displayProducts = products.slice(0, 60);

  const relatedCategories = getRelatedCategoriesForCategory(category.slug);
  const editorialDesc = getCategoryDescription(category.slug, category.title, products.length);

  // Dynamic FAQ tailored to category
  const faqs = [
    {
      question: `What types of ${category.title.toLowerCase()} apparel are available?`,
      answer: `Our ${category.title.toLowerCase()} collection includes classic heavyweight tees, soft tri-blend shirts, v-necks, tank tops, pullover hoodies, and crewneck sweatshirts in sizes from S to 5XL.`
    },
    {
      question: `How do I choose the best size for ${category.title.toLowerCase()}?`,
      answer: `All products feature an exact sizing chart on their TeePublic product page with chest and length measurements. For a relaxed fit, many customers choose to size up one size.`
    },
    {
      question: `How is the print quality and durability of these designs?`,
      answer: `Designs are produced using state-of-the-art Direct-to-Garment (DTG) printing with eco-friendly inks that sink directly into the fabric fibers for rich color and long-lasting wash durability.`
    },
    {
      question: `Where does my order ship from?`,
      answer: `Orders are fulfilled and shipped globally through TeePublic's network of regional fulfillment centers across the US, UK, Europe, and Australia to ensure fast international delivery.`
    }
  ];

  // Collection & Breadcrumb Schema (removed repetitive boilerplate FAQPage schema across 501 categories)
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://blackpantherstore.co.za' },
          { '@type': 'ListItem', position: 2, name: 'Categories', item: 'https://blackpantherstore.co.za/categories' },
          { '@type': 'ListItem', position: 3, name: category.title, item: `https://blackpantherstore.co.za/${category.slug}` },
        ],
      },
      {
        '@type': 'CollectionPage',
        '@id': `https://blackpantherstore.co.za/${category.slug}#webpage`,
        name: `Best ${category.title}`,
        description: editorialDesc,
        url: `https://blackpantherstore.co.za/${category.slug}`,
        mainEntity: {
          '@type': 'ItemList',
          numberOfItems: category.productIds.length,
          itemListElement: displayProducts.slice(0, 12).map((p, idx) => ({
            '@type': 'ListItem',
            position: idx + 1,
            url: `https://blackpantherstore.co.za/design/${p.slug}`,
            name: p.title,
          })),
        },
      }
    ]
  };

  return (
    <div className="min-h-screen bg-white">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      {/* Breadcrumb */}
      <div className="bg-white border-b border-slate-200 py-3 px-4">
        <div className="container mx-auto text-sm text-slate-500 flex items-center gap-2 flex-wrap">
          <Link href="/" className="hover:text-indigo-600 transition-colors">Home</Link>
          <span>/</span>
          <Link href="/categories" className="hover:text-indigo-600 transition-colors">Categories</Link>
          <span>/</span>
          <span className="text-slate-900 font-medium capitalize">{category.title}</span>
        </div>
      </div>
      
      {/* Hero Section */}
      <div className="bg-slate-900 text-white py-20 relative overflow-hidden">
        <div className="absolute inset-0 opacity-10 bg-[url('https://www.transparenttextures.com/patterns/cubes.png')] mix-blend-overlay"></div>
        <div className="container mx-auto px-4 relative z-10 text-center">
          <div className="inline-flex items-center justify-center flex-wrap gap-1.5 sm:gap-2 px-3 py-1 bg-indigo-500/20 border border-indigo-400/30 rounded-full text-indigo-300 font-semibold tracking-normal sm:tracking-wider uppercase mb-4 text-[11px] sm:text-xs max-w-full text-center">
            <span>&#10024;</span> Curated Collection &mdash; {products.length} Designs
          </div>
          <h1 className="text-3xl sm:text-4xl md:text-6xl font-extrabold tracking-tight mb-6 capitalize break-words hyphens-auto">
            {category.title}
          </h1>
          <p className="text-lg md:text-xl text-slate-300 max-w-3xl mx-auto leading-relaxed">
            {editorialDesc}
          </p>
        </div>
      </div>

      <main className="container mx-auto px-4 py-16">
        {/* Main Grid */}
        <ProductGrid products={displayProducts} />

        {/* Curation indicator for large categories */}
        {products.length > 60 && (
          <div className="my-8 p-4 sm:p-6 bg-slate-50 rounded-2xl border border-slate-200 text-center max-w-2xl mx-auto">
            <p className="text-slate-700 font-medium mb-3 text-sm sm:text-base">
              Showing <strong>60</strong> of <strong>{products.length.toLocaleString()}</strong> designs in this curated collection.
            </p>
            <Link
              href="/designs"
              className="inline-flex items-center justify-center flex-wrap gap-1 sm:gap-2 max-w-full px-4 sm:px-6 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white text-xs sm:text-sm font-semibold rounded-xl transition-all shadow-sm text-center break-words"
            >
              Explore Complete Catalog in All Designs →
            </Link>
          </div>
        )}

        {/* Buying Guide / SEO Content block */}
        <section className="my-20 bg-slate-50 rounded-3xl p-8 md:p-12 border border-slate-100">
          <div className="max-w-3xl mx-auto text-center">
            <h2 className="text-3xl font-bold text-slate-900 mb-6">Why Shop Our {category.title}?</h2>
            <p className="text-lg text-slate-600 mb-8 leading-relaxed">
              When you purchase from our <strong>{category.title}</strong> collection, you directly support independent digital artists and designers. Every garment is made to order using premium combed cotton blends and environmentally friendly inks.
            </p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-8 text-left mt-12">
              <div className="bg-white p-6 rounded-2xl border border-slate-100 shadow-sm">
                <div className="text-2xl mb-2">&#127912;</div>
                <h3 className="font-bold text-slate-900 mb-2">Original Art</h3>
                <p className="text-sm text-slate-600">Exclusive graphics and concepts not found in retail big-box stores.</p>
              </div>
              <div className="bg-white p-6 rounded-2xl border border-slate-100 shadow-sm">
                <div className="text-2xl mb-2">&#128083;</div>
                <h3 className="font-bold text-slate-900 mb-2">Premium Fabrics</h3>
                <p className="text-sm text-slate-600">Ultra-soft, pre-shrunk cotton for all-day comfort and durability.</p>
              </div>
              <div className="bg-white p-6 rounded-2xl border border-slate-100 shadow-sm">
                <div className="text-2xl mb-2">&#127758;</div>
                <h3 className="font-bold text-slate-900 mb-2">Worldwide Delivery</h3>
                <p className="text-sm text-slate-600">Reliable global shipping via TeePublic&apos;s fulfillment centers.</p>
              </div>
            </div>
          </div>
        </section>

        {/* FAQ Section */}
        <section className="my-20 max-w-3xl mx-auto">
          <h2 className="text-3xl font-bold text-slate-900 mb-8 text-center">Frequently Asked Questions</h2>
          <div className="space-y-6">
            {faqs.map((faq, i) => (
              <div key={i} className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm">
                <h3 className="text-lg font-bold text-slate-900 mb-3">{faq.question}</h3>
                <p className="text-slate-600 leading-relaxed">{faq.answer}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Related Categories */}
        {relatedCategories.length > 0 && (
          <section className="my-20 border-t border-slate-200 pt-16 text-center">
            <h2 className="text-2xl font-bold text-slate-900 mb-8">More Collections You&apos;ll Love</h2>
            <div className="flex flex-wrap justify-center gap-4">
              {relatedCategories.map(cat => (
                <Link 
                  key={cat.slug} 
                  href={`/${cat.slug}`}
                  className="max-w-full text-center px-4 sm:px-6 py-2 sm:py-3 text-xs sm:text-base bg-white border-2 border-slate-100 hover:border-indigo-600 text-slate-700 hover:text-indigo-700 rounded-xl font-semibold shadow-sm hover:shadow-md transition-all duration-300 break-words hyphens-auto"
                >
                  {cat.title}
                </Link>
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
