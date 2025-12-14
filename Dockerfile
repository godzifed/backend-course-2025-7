FROM node:18-alpine

WORKDIR /app

COPY package*.json ./

RUN npm install

# Копіюємо все інше (але docker-compose буде перезаписувати це через volumes для розробки)
COPY . .

EXPOSE 3000 9229

# Запуск через npm run dev для nodemon та дебагу
CMD ["npm", "run", "dev"]