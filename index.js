// 1. ПІДКЛЮЧЕННЯ DOTENV (Має бути найпершим!)
require('dotenv').config();

const express = require('express');
const { program } = require('commander');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const swaggerUi = require('swagger-ui-express');
const YAML = require('yamljs');

const app = express();

// 2. НАЛАШТУВАННЯ АРГУМЕНТІВ (Залишаємо для сумісності)
program
  .option('-h, --host <host>', 'Server host')
  .option('-p, --port <port>', 'Server port')
  .option('-c, --cache <path>', 'Cache directory');

program.parse(process.argv);
const options = program.opts();

// 3. ГОЛОВНА ЗМІНА: ПРІОРИТЕТ КОНФІГУРАЦІЇ
// Спочатку шукаємо в .env (process.env), потім в аргументах CLI, потім дефолт
const PORT = process.env.PORT || options.port || 3000;
const HOST = process.env.HOST || options.host || '0.0.0.0'; // 0.0.0.0 важливо для Docker!
const CACHE = process.env.CACHE_DIR || options.cache || './cache';

// Перевірка та створення папки кешу
if (!fs.existsSync(CACHE)) {
  fs.mkdirSync(CACHE, { recursive: true });
}

// Налаштування Multer (збереження файлів)
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, CACHE);
  },
  filename: function (req, file, cb) {
    cb(null, file.originalname);
  }
});
const upload = multer({ storage: storage });

// Middleware для парсингу JSON та форм
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// "База даних" в пам'яті (поки що)
let inventory = [];

// ================= МАРШРУТИ =================

// 1. GET /inventory - Отримати всі товари
app.get('/inventory', (req, res) => {
  // Додаємо посилання на фото до кожного елемента
  const response = inventory.map(item => ({
    ...item,
    photoUrl: item.photo ? `http://${HOST}:${PORT}/inventory/${item.id}/photo` : null
  }));
  res.status(200).json(response);
});

// 2. GET /inventory/:id - Отримати один товар
app.get('/inventory/:id', (req, res) => {
  const item = inventory.find(i => i.id === req.params.id);
  if (item) {
    res.status(200).json({
      ...item,
      photoUrl: item.photo ? `http://${HOST}:${PORT}/inventory/${item.id}/photo` : null
    });
  } else {
    res.status(404).send('Not found');
  }
});

// 3. POST /register - Створити товар (з фото)
app.post('/register', upload.single('photo'), (req, res) => {
  if (!req.body.inventory_name) {
    return res.status(400).send('Inventory name is required');
  }

  const newItem = {
    id: Date.now().toString(),
    inventory_name: req.body.inventory_name,
    description: req.body.description || '',
    photo: req.file ? req.file.filename : null
  };

  inventory.push(newItem);
  res.status(201).send('Created');
});

// 4. PUT /inventory/:id/photo - Оновити фото
app.put('/inventory/:id/photo', upload.single('photo'), (req, res) => {
  const item = inventory.find(i => i.id === req.params.id);
  if (!item) return res.status(404).send('Not found');
  
  if (!req.file) return res.status(400).send('No file uploaded');

  item.photo = req.file.filename;
  res.status(200).send('Photo updated');
});

// 5. GET /inventory/:id/photo - Отримати файл фото
app.get('/inventory/:id/photo', (req, res) => {
  const item = inventory.find(i => i.id === req.params.id);
  if (!item || !item.photo) return res.status(404).send('Not found');

  // ВАЖЛИВО: Використовуємо path.resolve для Docker
  const filePath = path.resolve(CACHE, item.photo);
  
  if (fs.existsSync(filePath)) {
    res.sendFile(filePath);
  } else {
    res.status(404).send('File missing');
  }
});

// 6. DELETE /inventory/:id - Видалити товар
app.delete('/inventory/:id', (req, res) => {
  const index = inventory.findIndex(i => i.id === req.params.id);
  if (index !== -1) {
    inventory.splice(index, 1);
    res.status(200).send('Deleted');
  } else {
    res.status(404).send('Not found');
  }
});

// 7. PUT /inventory/:id - Оновити дані товару (JSON)
app.put('/inventory/:id', (req, res) => {
  const item = inventory.find(i => i.id === req.params.id);
  if (!item) return res.status(404).send('Not found');

  if (req.body.inventory_name) item.inventory_name = req.body.inventory_name;
  if (req.body.description) item.description = req.body.description;
  
  res.status(200).json(item);
});

// 8. POST /search - Пошук (HTML форма)
app.post('/search', (req, res) => {
    const query = req.body.query ? req.body.query.toLowerCase() : '';
    const hasPhoto = req.body.has_photo === 'on';
  
    const results = inventory.filter(item => {
      const matchesName = item.inventory_name.toLowerCase().includes(query);
      return hasPhoto ? (matchesName && item.photo) : matchesName;
    });
  
    // Формуємо просту HTML відповідь
    let html = '<h1>Search Results</h1><ul>';
    results.forEach(item => {
        let photoLink = item.photo ? `<br><a href="/inventory/${item.id}/photo">View Photo</a>` : '';
        html += `<li><b>${item.inventory_name}</b>: ${item.description} ${photoLink}</li>`;
    });
    html += '</ul><a href="/SearchForm.html">Back</a>';
    
    res.send(html);
});

// 9. Статичні файли (для HTML форм)
// Обслуговуємо файли з поточної папки
app.use(express.static(__dirname));

// ================= SWAGGER =================
try {
    const swaggerDocument = YAML.load('./swagger.yaml');
    app.use('/docs', swaggerUi.serve, swaggerUi.setup(swaggerDocument));
} catch (e) {
    console.log("Swagger file not found or invalid.");
}

// ================= ЗАПУСК СЕРВЕРА =================
// Використовуємо змінні PORT та HOST, які ми визначили на початку
app.listen(PORT, HOST, () => {
  console.log(`Server running inside DOCKER at http://${HOST}:${PORT}`);
  console.log(`Cache directory: ${CACHE}`);
});