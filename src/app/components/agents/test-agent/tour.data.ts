export const STEPS_BUTTONS = {
    back: {
      classes: "back-button",
      secondary: true,
      text: "Atrás",
      type: "back"
    },
    cancel: {
      classes: "cancel-button",
      secondary: true,
      text: "Salir",
      type: "cancel"
    },
    next: {
      classes: "next-button",
      text: "Siguiente",
      type: "next"
    },
    finish: {
        classes: "finish-button",
        text: "Entendido",
        type: "next"
      }
  };
  
  export const defaultStepOptions = {
    classes:'class-1 class-2',
    scrollTo: true,
    cancelIcon: {
      enabled: true
    }
  };

  export const addSteps:any = [
    {
        id: 'chat-toggle',
        title: "Este es el botón de tu agente",
        text: 'Tus clientes lo verán en tu sitio web. Tócalo para abrir el chat y empezar a probar tu agente.',
        attachTo: {
            element: '#chat-toggle',
            on:'bottom'
        },
        scrollTo: false,
        buttons: [STEPS_BUTTONS.next],
        
      },
      {
        id: 'btn-volver',
        title: "Volver a tus agentes",
        text: 'Cuando termines de probar, regresa aquí a la lista de tus agentes.',
        attachTo: {
            element: '#btn-volver',
            on:'bottom'
        },
        buttons: [STEPS_BUTTONS.finish],
        classes: "custom-class-name-1 custom-class-name-2",
       
      }
  ];
  
  