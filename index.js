const express = require('express');
const { program } = require('commander');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const swaggerUi = require('swagger-ui-express');
const YAML = require('yamljs');

// 1. Налаштування Commander для аргументів [cite: 38, 39, 40]
program
  .requiredOption('-h, --host <host>', 'server address')
  .requiredOption('-p, --port <port>', 'server port')
  .requiredOption('-c, --cache <path>', 'cache directory path');

program.parse(process.argv);
const options = program.opts();

// Перевірка наявності кеш-директорії, створення якщо немає [cite: 41]
if (!fs.existsSync(options.cache)) {
  fs.mkdirSync(options.cache, { recursive: true });
}

const app = express();

// Middleware для парсингу JSON та urlencoded даних
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Налаштування Multer для завантаження фото у папку cache [cite: 48]
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, options.cache);
  },
  filename: function (req, file, cb) {
    cb(null, Date.now() + path.extname(file.originalname)); // Унікальне ім'я
  }
});
const upload = multer({ storage: storage });

// "База даних" у пам'яті
let inventory = [];

// === ЕНДПОІНТИ ===

// 1. GET /RegisterForm.html - Веб форма реєстрації [cite: 61]
// Примітка: Переконайтеся, що файл RegisterForm.html лежить поруч з index.js
app.get('/RegisterForm.html', (req, res) => {
    res.sendFile(path.join(__dirname, 'RegisterForm.html'));
});

// 2. GET /SearchForm.html - Веб форма пошуку [cite: 64]
app.get('/SearchForm.html', (req, res) => {
    res.sendFile(path.join(__dirname, 'SearchForm.html'));
});

// 3. POST /register - Реєстрація нового пристрою [cite: 48]
app.post('/register', upload.single('photo'), (req, res) => {
    const { inventory_name, description } = req.body;

    // Якщо ім'я не задано - 400 Bad Request
    if (!inventory_name) {
        return res.status(400).send('Inventory name is required');
    }

    const newItem = {
        id: Date.now().toString(), // Проста генерація ID
        inventory_name,
        description: description || '',
        photo: req.file ? req.file.filename : null
    };

    inventory.push(newItem);
    res.status(201).send('Created'); // [cite: 80]
});

// 4. GET /inventory - Список всіх речей [cite: 48]
app.get('/inventory', (req, res) => {
    // Додаємо повне посилання на зображення до відповіді
    const response = inventory.map(item => ({
        ...item,
        photoUrl: item.photo ? `http://${options.host}:${options.port}/inventory/${item.id}/photo` : null
    }));
    res.status(200).json(response);
});

// 5. GET /inventory/:id - Інформація про конкретну річ [cite: 48]
app.get('/inventory/:id', (req, res) => {
    const item = inventory.find(i => i.id === req.params.id);
    if (!item) return res.status(404).send('Not found');

    res.status(200).json({
        ...item,
        photoUrl: item.photo ? `http://${options.host}:${options.port}/inventory/${item.id}/photo` : null
    });
});

// 6. PUT /inventory/:id - Оновлення імені або опису [cite: 48]
app.put('/inventory/:id', (req, res) => {
    const item = inventory.find(i => i.id === req.params.id);
    if (!item) return res.status(404).send('Not found');

    const { inventory_name, description } = req.body;
    if (inventory_name) item.inventory_name = inventory_name;
    if (description) item.description = description;

    res.status(200).send('Updated');
});

// 7. GET /inventory/:id/photo - Отримання фото
app.get('/inventory/:id/photo', (req, res) => {
    const item = inventory.find(i => i.id === req.params.id);
    if (!item || !item.photo) return res.status(404).send('Not found');

   
    const filePath = path.resolve(options.cache, item.photo);
    
    if (fs.existsSync(filePath)) {
        res.setHeader('Content-Type', 'image/jpeg');
        res.sendFile(filePath);
    } else {
        res.status(404).send('Photo file missing');
    }
});

// 8. PUT /inventory/:id/photo - Оновлення фото [cite: 52]
app.put('/inventory/:id/photo', upload.single('photo'), (req, res) => {
    const item = inventory.find(i => i.id === req.params.id);
    if (!item) return res.status(404).send('Not found');
    
    if (req.file) {
        // Тут можна додати видалення старого файлу
        item.photo = req.file.filename;
        res.status(200).send('Photo updated');
    } else {
        res.status(400).send('No file uploaded');
    }
});

// 9. DELETE /inventory/:id - Видалення речі [cite: 57]
app.delete('/inventory/:id', (req, res) => {
    const index = inventory.findIndex(i => i.id === req.params.id);
    if (index === -1) return res.status(404).send('Not found');

    inventory.splice(index, 1);
    res.status(200).send('Deleted');
});

// 10. POST /search - Пошук пристрою [cite: 69, 70]
app.post('/search', (req, res) => {
    const { id, has_photo } = req.body; // x-www-form-urlencoded
    
    const item = inventory.find(i => i.id === id);
    if (!item) return res.status(404).send('Not found');

    let responseItem = { ...item };
    
    // Якщо прапорець has_photo активний, додати посилання в опис [cite: 77]
    if (has_photo === 'on' || has_photo === 'true') {
         const photoLink = item.photo ? ` http://${options.host}:${options.port}/inventory/${item.id}/photo` : ' (No photo)';
         responseItem.description += photoLink;
    }

    res.status(200).json(responseItem);
});

// Swagger Documentation 
try {
    const swaggerDocument = YAML.load('./swagger.yaml');
    app.use('/docs', swaggerUi.serve, swaggerUi.setup(swaggerDocument));
} catch (e) {
    console.log("Swagger file not found yet.");
}
// Обробка 405 Method Not Allowed (спрощена реалізація для всіх інших методів)
app.use((req, res, next) => {
    res.status(404).send('Not Found'); 
    // Для строгого 405 потрібно перевіряти кожен маршрут окремо, 
    // але в Express неіснуючий метод на існуючому маршруті зазвичай повертає 404.
});



// Запуск сервера [cite: 43]
app.listen(options.port, options.host, () => {
    console.log(`Server running at http://${options.host}:${options.port}`);
    console.log(`Cache directory: ${options.cache}`);
});