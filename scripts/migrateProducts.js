const db = require("../firebaseAdmin");
const products = require("../data/products.json");

async function migrate() {
  for (let p of products) {
    await db.collection("products").doc(String(p.id)).set({
      name: p.name,
      category: p.category,
      price: Number(p.price),
      description: p.description,
      imageURL: p.imageURL,
      features: p.features,
      quantity: Number(p.quantity),
      inStock: Boolean(p.inStock),
      createdAt: new Date()
    });

    console.log(`✅ Migrated product ${p.id}`);
  }

  console.log("🎉 Products migrated successfully");
  process.exit(0);
}

migrate().catch(console.error);
