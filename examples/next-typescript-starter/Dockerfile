FROM node:22-alpine

WORKDIR /usr/app

COPY . .

RUN yarn install --production

RUN printenv

RUN yarn build

CMD [ "yarn", "start" ]