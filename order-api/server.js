const { createServer } = require('./app');

const port = Number(process.env.PORT || 3000);
const pricingUrl = process.env.PRICING_URL || 'http://pricing-engine:8080';

createServer({ pricingUrl }).listen(port, () => console.log(`order-api on :${port} -> ${pricingUrl}`));
